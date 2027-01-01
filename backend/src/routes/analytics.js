import express from 'express';
import Order from '../models/Order.js';
import EventLog from '../models/EventLog.js';
import CountryConfig from '../models/CountryConfig.js';
import EmailCampaign from '../models/EmailCampaign.js';
import AuditLog from '../models/AuditLog.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { getExchangeRates } from '../services/exchangeRateService.js';
import {
  DEFAULT_ABANDONMENT_WINDOW_MINUTES,
  SLA_CUSTOMS_HOURS,
  computeSessionAbandonment,
  computeOrderActualDurations
} from '../services/analyticsService.js';
import { getRefundedCentsByOrderIds, toCents, fromCents } from '../services/settlementService.js';

const router = express.Router();

// Financial charts use the cash retained after confirmed refunds. Keep original order totals intact.
const netRevenue = [
  { $lookup: {
    from: 'returnrequests', localField: '_id', foreignField: 'orderId',
    pipeline: [{ $match: {status:'refunded'} }, { $project: {amount:{$ifNull:['$refundedAmountUSD','$requestedRefundUSD']}} }],
    as: 'refunds'
  }},
  { $set: { netUSD: { $max: [0, {$subtract:['$totalUSD', {$sum:'$refunds.amount'}]}] } } },
  { $set: { netLocal: {$cond:[{$gt:['$totalUSD',0]}, {$multiply:['$totalLocal',{$divide:['$netUSD','$totalUSD']}]}, 0]} } }
];

function addDurations(groups, key, customs, transit) {
  const row = groups.get(key) || { cSum: 0, cCount: 0, tSum: 0, tCount: 0 };
  if (customs !== null) {
    row.cSum += customs;
    row.cCount++;
  }
  if (transit !== null) {
    row.tSum += transit;
    row.tCount++;
  }
  groups.set(key, row);
}

function durationMetrics(estimate, actual) {
  const estimatedCustomsHours = Number(estimate.avgCustomsHours.toFixed(1));
  const estimatedTransitDays = Number((estimate.avgTransitHours / 24).toFixed(1));
  const actualCustomsHours = actual?.cCount ? Number((actual.cSum / actual.cCount).toFixed(1)) : null;
  const actualTransitDays = actual?.tCount ? Number((actual.tSum / actual.tCount / 24).toFixed(1)) : null;
  return {
    avgCustomsHours: actualCustomsHours ?? estimatedCustomsHours,
    actualCustomsHours,
    estimatedCustomsHours,
    measuredOrders: actual?.cCount || 0,
    measuredCustomsOrders: actual?.cCount || 0,
    avgTransitDays: actualTransitDays ?? estimatedTransitDays,
    actualTransitDays,
    estimatedTransitDays,
    measuredTransitOrders: actual?.tCount || 0,
    orders: estimate.orders
  };
}

router.get('/dashboard', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const days = Math.min(365, Math.max(7, Number(req.query.days) || 180));
    const countryFilter = req.query.country && req.query.country !== 'all' ? String(req.query.country).toUpperCase() : null;
    const categoryFilter = req.query.category && req.query.category !== 'all' ? String(req.query.category) : null;
    const utmFilter = req.query.utmSource && req.query.utmSource !== 'all' ? String(req.query.utmSource) : null;
    const rawWin = Number(req.query.abandonWindowMinutes);
    const windowMinutes = Number.isFinite(rawWin) && rawWin >= 0.001
      ? rawWin
      : DEFAULT_ABANDONMENT_WINDOW_MINUTES;

    const now = new Date();
    const since = new Date(now.getTime() - days * 24 * 3600 * 1000);

    // Base order match (excluding cancelled & lost for revenue/order KPIs)
    const orderMatchAll = { createdAt: { $gte: since } };
    if (countryFilter) orderMatchAll.destinationCountry = countryFilter;
    if (categoryFilter) orderMatchAll['items.category'] = categoryFilter;
    if (utmFilter) orderMatchAll['utm.source'] = utmFilter;

    const orderMatchValid = { ...orderMatchAll, status: { $nin: ['pending_payment', 'cancelled', 'lost'] } };

    // World map always keeps all countries (respecting days/category/utm) so clicking any country cross-filters cleanly
    const worldMapMatch = { createdAt: { $gte: since }, status: { $nin: ['pending_payment', 'cancelled', 'lost'] } };
    if (categoryFilter) worldMapMatch['items.category'] = categoryFilter;
    if (utmFilter) worldMapMatch['utm.source'] = utmFilter;

    // When filtering by category, attribute only the matching category's share of order net revenue.
    const effectiveNetRevenue = categoryFilter
      ? [
          ...netRevenue,
          {
            $set: {
              _catMatchSubtotal: {
                $sum: {
                  $map: {
                    input: {
                      $filter: {
                        input: '$items',
                        as: 'it',
                        cond: { $eq: ['$$it.category', categoryFilter] }
                      }
                    },
                    as: 'm',
                    in: { $ifNull: ['$$m.lineTotalUSD', 0] }
                  }
                }
              }
            }
          },
          {
            $set: {
              _catShare: {
                $cond: [
                  { $gt: ['$subtotalUSD', 0] },
                  { $min: [1, { $divide: ['$_catMatchSubtotal', '$subtotalUSD'] }] },
                  1
                ]
              }
            }
          },
          {
            $set: {
              netUSD: { $multiply: ['$netUSD', '$_catShare'] },
              netLocal: { $multiply: ['$netLocal', '$_catShare'] }
            }
          }
        ]
      : netRevenue;

    // Event log match for funnel & UTM counts
    const eventMatch = { createdAt: { $gte: since }, isSuspiciousBot: { $ne: true } };
    if (countryFilter) eventMatch.country = countryFilter;
    if (categoryFilter) eventMatch.category = categoryFilter;
    if (utmFilter) eventMatch.utmSource = utmFilter;

    const [
      countries,
      fx,
      kpiAgg,
      worldAgg,
      trendAgg,
      customsByCountryAgg,
      customsByCarrierAgg,
      abandonmentEvents,
      utmOrderAgg,
      utmEventAgg,
      emailPerfAgg,
      emailHeatmapAgg,
      currencyMixAgg,
      funnelAgg,
      timelineOrders,
      cancelledOrdersCount,
      lostOrdersCount,
      failedPaymentsCount,
      suspiciousBotsCount,
      bruteForceCount,
      affiliateFraudCount,
      recentAudits
    ] = await Promise.all([
      CountryConfig.find().lean(),
      getExchangeRates(),
      Order.aggregate([
        { $match: orderMatchValid },
        ...effectiveNetRevenue,
        {
          $group: {
            _id: null,
            totalRevenueUSD: { $sum: '$netUSD' },
            totalOrders: { $sum: 1 },
            avgOrderValueUSD: { $avg: '$netUSD' },
            avgCustomsHours: { $avg: '$customsHours' },
            avgTransitHours: { $avg: '$transitHours' },
            avgShippingRatio: { $avg: '$shippingToOrderRatio' }
          }
        }
      ]),
      Order.aggregate([
        { $match: worldMapMatch },
        ...effectiveNetRevenue,
        {
          $group: {
            _id: '$destinationCountry',
            revenueUSD: { $sum: '$netUSD' },
            revenueLocal: { $sum: '$netLocal' },
            orders: { $sum: 1 },
            avgCustomsHours: { $avg: '$customsHours' }
          }
        }
      ]),
      Order.aggregate([
        { $match: orderMatchValid },
        ...effectiveNetRevenue,
        {
          $group: {
            _id: {
              $dateToString: { format: days <= 45 ? '%Y-%m-%d' : '%Y-%m', date: '$createdAt' }
            },
            revenueUSD: { $sum: '$netUSD' },
            orders: { $sum: 1 },
            avgOrderValueUSD: { $avg: '$netUSD' }
          }
        },
        { $sort: { _id: 1 } }
      ]),
      Order.aggregate([
        { $match: orderMatchValid },
        {
          $group: {
            _id: '$destinationCountry',
            avgCustomsHours: { $avg: '$customsHours' },
            avgTransitHours: { $avg: '$transitHours' },
            orders: { $sum: 1 }
          }
        },
        { $sort: { avgCustomsHours: -1 } }
      ]),
      Order.aggregate([
        { $match: orderMatchValid },
        {
          $group: {
            _id: '$carrier',
            carrierName: { $first: '$carrierName' },
            avgCustomsHours: { $avg: '$customsHours' },
            avgTransitHours: { $avg: '$transitHours' },
            orders: { $sum: 1 }
          }
        },
        { $sort: { avgCustomsHours: 1 } }
      ]),
      // Fetch raw non-bot cart/checkout/purchase events BEFORE dimension filtering so session purchase linking never drops conversions
      EventLog.find({
        createdAt: { $gte: since },
        isSuspiciousBot: { $ne: true },
        eventType: { $in: ['add_to_cart', 'shipping_estimated', 'begin_checkout', 'cart_abandoned', 'purchase'] }
      })
        .select('sessionId eventType country category utmSource cartValueUSD shippingRatio hasShippingQuote createdAt')
        .lean(),
      Order.aggregate([
        { $match: orderMatchValid },
        ...netRevenue,
        {
          $group: {
            _id: '$utm.source',
            orders: { $sum: 1 },
            revenueUSD: { $sum: '$netUSD' }
          }
        }
      ]),
      EventLog.aggregate([
        { $match: eventMatch },
        {
          $group: {
            _id: '$utmSource',
            events: { $sum: 1 },
            carts: { $sum: { $cond: [{ $eq: ['$eventType', 'add_to_cart'] }, 1, 0] } }
          }
        }
      ]),
      EmailCampaign.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: '$isTimezoneOptimized',
            total: { $sum: 1 },
            openedOrClicked: {
              $sum: { $cond: [{ $in: ['$status', ['opened', 'clicked']] }, 1, 0] }
            },
            clicked: { $sum: { $cond: [{ $eq: ['$status', 'clicked'] }, 1, 0] } }
          }
        }
      ]),
      EmailCampaign.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: { timezone: '$timezone', hour: '$targetLocalHour' },
            total: { $sum: 1 },
            openedOrClicked: {
              $sum: { $cond: [{ $in: ['$status', ['opened', 'clicked']] }, 1, 0] }
            },
            clicked: { $sum: { $cond: [{ $eq: ['$status', 'clicked'] }, 1, 0] } }
          }
        },
        { $sort: { '_id.timezone': 1, '_id.hour': 1 } }
      ]),
      Order.aggregate([
        { $match: orderMatchValid },
        ...netRevenue,
        {
          $group: {
            _id: '$currency',
            orders: { $sum: 1 },
            revenueUSD: { $sum: '$netUSD' },
            revenueLocalActual: { $sum: '$netLocal' }
          }
        },
        { $sort: { revenueUSD: -1 } }
      ]),
      EventLog.aggregate([
        {
          $match: {
            ...eventMatch,
            eventType: { $in: ['page_view', 'product_view', 'add_to_cart', 'begin_checkout', 'purchase'] }
          }
        },
        {
          $group: {
            _id: '$eventType',
            sessions: { $addToSet: '$sessionId' },
            events: { $sum: 1 }
          }
        },
        { $project: { sessions: { $size: '$sessions' }, events: 1 } }
      ]),
      Order.find(worldMapMatch).select('-_id destinationCountry carrier timeline.status timeline.timestamp').lean(),
      Order.countDocuments({ ...orderMatchAll, status: 'cancelled' }),
      Order.countDocuments({ ...orderMatchAll, status: 'lost' }),
      AuditLog.countDocuments({ action: 'PAYMENT_TAMPER_DETECTED' }),
      EventLog.countDocuments({ isSuspiciousBot: true }),
      AuditLog.countDocuments({ action: { $in: ['BRUTE_FORCE_LOCK', 'LOGIN_FAILED'] } }),
      AuditLog.countDocuments({ action: 'AFFILIATE_CLICK_FRAUD' }),
      AuditLog.find().sort({ createdAt: -1 }).limit(25).lean()
    ]);

    const countryMap = new Map(countries.map((c) => [c.code, c]));

    // 1. Session-based abandonment with 30-minute inactivity window & last-intent attribution
    const abandonment = computeSessionAbandonment(abandonmentEvents, {
      now,
      windowMinutes,
      countryFilter,
      categoryFilter,
      utmFilter
    });
    const abandonMap = new Map(abandonment.byCountry.map((a) => [a.code, a]));

    // 2. Strict timeline-derived actual customs (customs_clearance -> cleared) & transit (in_transit -> delivered)
    const actualByCountry = new Map();
    const actualByCarrier = new Map();
    let globalCustomsSum = 0;
    let globalCustomsCount = 0;
    let globalTransitSum = 0;
    let globalTransitCount = 0;

    // The map needs every market. Filter only the carrier and overall totals.
    for (const o of timelineOrders) {
      const { actualCustomsHours, actualTransitHours } = computeOrderActualDurations(o.timeline);
      if (actualCustomsHours === null && actualTransitHours === null) continue;
      addDurations(actualByCountry, o.destinationCountry, actualCustomsHours, actualTransitHours);
      if (countryFilter && o.destinationCountry !== countryFilter) continue;

      addDurations(actualByCarrier, o.carrier, actualCustomsHours, actualTransitHours);
      if (actualCustomsHours !== null) {
        globalCustomsSum += actualCustomsHours;
        globalCustomsCount++;
      }
      if (actualTransitHours !== null) {
        globalTransitSum += actualTransitHours;
        globalTransitCount++;
      }
    }

    const worldMap = countries.map((c) => {
      const row = worldAgg.find((w) => w._id === c.code);
      const ab = abandonMap.get(c.code);
      const wAct = actualByCountry.get(c.code);
      const estCustoms = Number((row?.avgCustomsHours || c.avgCustomsHours).toFixed(1));
      const actualCustoms = wAct?.cCount ? Number((wAct.cSum / wAct.cCount).toFixed(1)) : null;
      const revUSD = Number((row?.revenueUSD || 0).toFixed(2));
      const rate = fx.rates[c.currency] || 1;
      return {
        code: c.code,
        name: c.name.en,
        nameVi: c.name.vi,
        mapName: c.mapName,
        currency: c.currency,
        currencySymbol: c.currencySymbol,
        revenueUSD: revUSD,
        revenueLocal: Number((revUSD * rate).toFixed(['JPY', 'KRW', 'VND'].includes(c.currency) ? 0 : 2)),
        orders: row?.orders || 0,
        avgCustomsHours: actualCustoms ?? estCustoms,
        actualCustomsHours: actualCustoms,
        estimatedCustomsHours: estCustoms,
        measuredCustomsOrders: wAct?.cCount || 0,
        abandonmentRatePct: ab ? ab.abandonmentRatePct : null,
        abandonmentSampleSize: ab ? ab.sampleSize : 0
      };
    });

    const abandonmentByCountry = abandonment.byCountry
      .filter((a) => countryMap.has(a.code) && a.sampleSize > 0)
      .map((a) => {
        const c = countryMap.get(a.code);
        return {
          code: a.code,
          name: c.name.en,
          nameVi: c.name.vi,
          avgShippingRatioPct: a.avgShippingRatioPct,
          shippingQuoteSessions: a.shippingQuoteSessions,
          abandonmentRatePct: a.abandonmentRatePct,
          sampleSize: a.sampleSize,
          addToCart: a.sampleSize,
          abandoned: a.abandoned,
          purchased: a.purchased,
          activeExcluded: a.activeExcluded
        };
      })
      .sort((a, b) => (b.avgShippingRatioPct ?? -1) - (a.avgShippingRatioPct ?? -1));

    // Currency Revenue Mix
    const totalCurrencyRevUSD = currencyMixAgg.reduce((s, x) => s + x.revenueUSD, 0);
    const currencyMix = currencyMixAgg.map((c) => ({
      currency: c._id,
      orders: c.orders,
      revenueUSD: Number(c.revenueUSD.toFixed(2)),
      revenueLocalActual: Number(c.revenueLocalActual.toFixed(c._id === 'JPY' || c._id === 'KRW' ? 0 : 2)),
      sharePct: totalCurrencyRevUSD > 0 ? Number(((c.revenueUSD / totalCurrencyRevUSD) * 100).toFixed(1)) : 0
    }));

    // 5-Step Export Conversion Funnel (distinct sessions)
    const funnelSteps = ['page_view', 'product_view', 'add_to_cart', 'begin_checkout', 'purchase'];
    const funnelLabels = {
      page_view: 'Lượt truy cập',
      product_view: 'Xem sản phẩm',
      add_to_cart: 'Thêm giỏ hàng',
      begin_checkout: 'Bắt đầu thanh toán',
      purchase: 'Đặt hàng thành công'
    };
    const funnelMap = new Map(funnelAgg.map((f) => [f._id, f]));
    const conversionFunnel = funnelSteps.map((step) => ({
      step,
      label: funnelLabels[step],
      sessions: funnelMap.get(step)?.sessions || 0,
      events: funnelMap.get(step)?.events || 0
    }));

    // Timezone Email Heatmap (Local Hour × Timezone)
    const emailHeatmap = emailHeatmapAgg.map((e) => ({
      timezone: e._id.timezone,
      hour: Number(e._id.hour ?? 9),
      total: e.total,
      openedOrClicked: e.openedOrClicked,
      openRatePct: e.total > 0 ? Number(((e.openedOrClicked / e.total) * 100).toFixed(1)) : 0,
      clickRatePct: e.total > 0 ? Number(((e.clicked / e.total) * 100).toFixed(1)) : 0
    }));

    // Merge UTM Attribution
    const utmSources = new Set([
      ...utmOrderAgg.map((x) => x._id || 'direct'),
      ...utmEventAgg.map((x) => x._id || 'direct')
    ]);
    const utmAttribution = [...utmSources]
      .map((src) => {
        const ord = utmOrderAgg.find((x) => (x._id || 'direct') === src);
        const ev = utmEventAgg.find((x) => (x._id || 'direct') === src);
        const events = ev?.events || 0;
        const orders = ord?.orders || 0;
        return {
          source: src,
          events,
          carts: ev?.carts || 0,
          orders,
          revenueUSD: Number((ord?.revenueUSD || 0).toFixed(2)),
          conversionRatePct: events > 0 ? Number(((orders / events) * 100).toFixed(1)) : 0
        };
      })
      .sort((a, b) => b.revenueUSD - a.revenueUSD);

    const kpi = kpiAgg[0] || {
      totalRevenueUSD: 0,
      totalOrders: 0,
      avgOrderValueUSD: 0,
      avgCustomsHours: 0,
      avgTransitHours: 0,
      avgShippingRatio: 0
    };

    const totalAllOrdersCount = kpi.totalOrders + cancelledOrdersCount + lostOrdersCount;
    const estimatedCustomsHours = Number((kpi.avgCustomsHours || 0).toFixed(1));
    const actualCustomsHours = globalCustomsCount > 0 ? Number((globalCustomsSum / globalCustomsCount).toFixed(1)) : null;
    const estimatedTransitDays = Number(((kpi.avgTransitHours || 0) / 24).toFixed(1));
    const actualTransitDays = globalTransitCount > 0 ? Number(((globalTransitSum / globalTransitCount) / 24).toFixed(1)) : null;
    const estimatedDeliveryDays = Number((((kpi.avgCustomsHours || 0) + (kpi.avgTransitHours || 0)) / 24).toFixed(1));

    const emailTimezonePerformance = emailPerfAgg.map((e) => ({
      segment: e._id ? 'Tối ưu múi giờ (09:30 địa phương)' : 'Gửi đồng loạt (Giờ VN)',
      isTimezoneOptimized: Boolean(e._id),
      total: e.total,
      openRatePct: e.total > 0 ? Number(((e.openedOrClicked / e.total) * 100).toFixed(1)) : 0,
      clickRatePct: e.total > 0 ? Number(((e.clicked / e.total) * 100).toFixed(1)) : 0
    }));

    res.json({
      filters: {
        days,
        country: countryFilter || 'all',
        category: categoryFilter || 'all',
        utmSource: utmFilter || 'all',
        abandonWindowMinutes: abandonment.windowMinutes
      },
      kpis: {
        totalRevenueUSD: Number((kpi.totalRevenueUSD || 0).toFixed(2)),
        totalOrders: kpi.totalOrders || 0,
        avgOrderValueUSD: Number((kpi.avgOrderValueUSD || 0).toFixed(2)),
        avgCustomsHours: actualCustomsHours ?? estimatedCustomsHours,
        actualCustomsHours,
        estimatedCustomsHours,
        measuredCustomsOrders: globalCustomsCount,
        avgDeliveryDays: actualTransitDays ?? estimatedDeliveryDays,
        actualTransitDays,
        estimatedTransitDays,
        estimatedDeliveryDays,
        measuredTransitOrders: globalTransitCount,
        avgShippingRatioPct: abandonment.overall.avgShippingRatioPct,
        orderAvgShippingRatioPct: Number(((kpi.avgShippingRatio || 0) * 100).toFixed(1)),
        shippingQuoteSampleSize: abandonment.overall.shippingQuoteSampleSize,
        abandonmentRatePct: abandonment.overall.abandonmentRatePct,
        abandonmentSampleSize: abandonment.overall.sampleSize,
        activeCartSessionsExcluded: abandonment.overall.activeExcluded,
        abandonmentWindowMinutes: abandonment.windowMinutes
      },
      worldMap,
      abandonmentByCountry,
      currencyMix,
      conversionFunnel,
      emailHeatmap,
      customsByCountry: customsByCountryAgg.map((x) => ({
        code: x._id,
        name: countryMap.get(x._id)?.name?.en || x._id,
        nameVi: countryMap.get(x._id)?.name?.vi || x._id,
        slaCustomsHours: SLA_CUSTOMS_HOURS[x._id] || 24,
        ...durationMetrics(x, actualByCountry.get(x._id))
      })),
      customsByCarrier: customsByCarrierAgg.map((x) => ({
        carrier: x._id,
        carrierName: x.carrierName,
        ...durationMetrics(x, actualByCarrier.get(x._id))
      })),
      revenueTrend: trendAgg.map((t) => ({
        period: t._id,
        revenueUSD: Number(t.revenueUSD.toFixed(2)),
        orders: t.orders,
        aovUSD: Number(t.avgOrderValueUSD.toFixed(2))
      })),
      utmAttribution,
      emailTimezonePerformance,
      securityMonitor: {
        cancellationRatePct:
          totalAllOrdersCount > 0 ? Number(((cancelledOrdersCount / totalAllOrdersCount) * 100).toFixed(1)) : 0,
        cancelledOrdersCount,
        lostOrdersCount,
        paymentTamperAttempts: failedPaymentsCount,
        suspiciousBotClicks: suspiciousBotsCount,
        authAnomalyAlerts: bruteForceCount,
        affiliateFraudAttempts: affiliateFraudCount,
        recentAudits
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Interactive Drill-Down endpoint: returns matching orders & customs documents
router.get('/drilldown', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const days = Math.min(365, Math.max(7, Number(req.query.days) || 180));
    const since = new Date(Date.now() - days * 24 * 3600 * 1000);
    const filter = { createdAt: { $gte: since }, status: { $nin: ['pending_payment', 'cancelled', 'lost'] } };

    if (req.query.country && req.query.country !== 'all') {
      filter.destinationCountry = String(req.query.country).toUpperCase();
    }
    if (req.query.category && req.query.category !== 'all') {
      filter['items.category'] = String(req.query.category);
    }
    if (req.query.utmSource && req.query.utmSource !== 'all') {
      filter['utm.source'] = String(req.query.utmSource);
    }

    const [rawOrders, totalCount] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).limit(30).lean(),
      Order.countDocuments(filter)
    ]);
    const refunds = await getRefundedCentsByOrderIds(rawOrders.map((o) => o._id));
    const orders = rawOrders.map((o) => {
      const refundedCents = refunds.get(String(o._id)) || 0;
      const totalCents = toCents(o.totalUSD);
      const netCents = Math.max(0, totalCents - refundedCents);
      return {
        ...o,
        refundedUSD: fromCents(refundedCents),
        netUSD: fromCents(netCents)
      };
    });
    res.json({ count: orders.length, totalCount, truncated: totalCount > orders.length, orders });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
