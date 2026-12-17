import express from 'express';
import Order from '../models/Order.js';
import EventLog from '../models/EventLog.js';
import CountryConfig from '../models/CountryConfig.js';
import EmailCampaign from '../models/EmailCampaign.js';
import AuditLog from '../models/AuditLog.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { getExchangeRates } from '../services/exchangeRateService.js';

const router = express.Router();

router.get('/dashboard', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const days = Math.min(365, Math.max(7, Number(req.query.days) || 180));
    const countryFilter = req.query.country && req.query.country !== 'all' ? String(req.query.country).toUpperCase() : null;
    const categoryFilter = req.query.category && req.query.category !== 'all' ? String(req.query.category) : null;
    const utmFilter = req.query.utmSource && req.query.utmSource !== 'all' ? String(req.query.utmSource) : null;

    const since = new Date(Date.now() - days * 24 * 3600 * 1000);

    // Base order match (excluding cancelled for revenue KPIs)
    const orderMatchAll = { createdAt: { $gte: since } };
    if (countryFilter) orderMatchAll.destinationCountry = countryFilter;
    if (categoryFilter) orderMatchAll['items.category'] = categoryFilter;
    if (utmFilter) orderMatchAll['utm.source'] = utmFilter;

    const orderMatchValid = { ...orderMatchAll, status: { $ne: 'cancelled' } };

    // World map always shows all countries (respecting days/category/utm) so clicking any country cross-filters cleanly!
    const worldMapMatch = { createdAt: { $gte: since }, status: { $ne: 'cancelled' } };
    if (categoryFilter) worldMapMatch['items.category'] = categoryFilter;
    if (utmFilter) worldMapMatch['utm.source'] = utmFilter;

    // Event log match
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
      abandonAgg,
      utmOrderAgg,
      utmEventAgg,
      emailPerfAgg,
      totalAllOrdersCount,
      cancelledOrdersCount,
      failedPaymentsCount,
      suspiciousBotsCount,
      bruteForceCount,
      recentAudits
    ] = await Promise.all([
      CountryConfig.find().lean(),
      getExchangeRates(),
      Order.aggregate([
        { $match: orderMatchValid },
        {
          $group: {
            _id: null,
            totalRevenueUSD: { $sum: '$totalUSD' },
            totalOrders: { $sum: 1 },
            avgOrderValueUSD: { $avg: '$totalUSD' },
            avgCustomsHours: { $avg: '$customsHours' },
            avgTransitHours: { $avg: '$transitHours' },
            avgShippingRatio: { $avg: '$shippingToOrderRatio' }
          }
        }
      ]),
      Order.aggregate([
        { $match: worldMapMatch },
        {
          $group: {
            _id: '$destinationCountry',
            revenueUSD: { $sum: '$totalUSD' },
            revenueLocal: { $sum: '$totalLocal' },
            orders: { $sum: 1 },
            avgCustomsHours: { $avg: '$customsHours' },
            avgShippingRatio: { $avg: '$shippingToOrderRatio' }
          }
        }
      ]),
      Order.aggregate([
        { $match: orderMatchValid },
        {
          $group: {
            _id: {
              $dateToString: { format: days <= 45 ? '%Y-%m-%d' : '%Y-%m', date: '$createdAt' }
            },
            revenueUSD: { $sum: '$totalUSD' },
            orders: { $sum: 1 },
            avgOrderValueUSD: { $avg: '$totalUSD' }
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
      EventLog.aggregate([
        {
          $match: {
            createdAt: { $gte: since },
            isSuspiciousBot: { $ne: true },
            eventType: { $in: ['add_to_cart', 'cart_abandoned', 'purchase'] },
            ...(categoryFilter ? { category: categoryFilter } : {}),
            ...(utmFilter ? { utmSource: utmFilter } : {})
          }
        },
        {
          $group: {
            _id: '$country',
            addToCart: { $sum: { $cond: [{ $eq: ['$eventType', 'add_to_cart'] }, 1, 0] } },
            abandoned: { $sum: { $cond: [{ $eq: ['$eventType', 'cart_abandoned'] }, 1, 0] } },
            purchased: { $sum: { $cond: [{ $eq: ['$eventType', 'purchase'] }, 1, 0] } },
            avgShippingRatio: { $avg: '$shippingRatio' }
          }
        },
        { $sort: { avgShippingRatio: -1 } }
      ]),
      Order.aggregate([
        { $match: orderMatchValid },
        {
          $group: {
            _id: '$utm.source',
            orders: { $sum: 1 },
            revenueUSD: { $sum: '$totalUSD' }
          }
        }
      ]),
      EventLog.aggregate([
        { $match: eventMatch },
        {
          $group: {
            _id: '$utmSource',
            events: { $sum: 1 },
            carts: { $sum: { $cond: [{ $eq: ['$eventType', 'add_to_cart'] }, 1, 0] } },
            purchases: { $sum: { $cond: [{ $eq: ['$eventType', 'purchase'] }, 1, 0] } }
          }
        }
      ]),
      EmailCampaign.aggregate([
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
      Order.countDocuments(orderMatchAll),
      Order.countDocuments({ ...orderMatchAll, status: 'cancelled' }),
      AuditLog.countDocuments({ action: 'PAYMENT_TAMPER_DETECTED' }),
      EventLog.countDocuments({ isSuspiciousBot: true }),
      AuditLog.countDocuments({ action: { $in: ['BRUTE_FORCE_LOCK', 'LOGIN_FAILED'] } }),
      AuditLog.find().sort({ createdAt: -1 }).limit(25).lean()
    ]);

    const countryMap = new Map(countries.map((c) => [c.code, c]));
    const abandonMap = new Map(abandonAgg.map((a) => [a._id, a]));

    const worldMap = countries.map((c) => {
      const row = worldAgg.find((w) => w._id === c.code);
      const ab = abandonMap.get(c.code);
      const abandonRate = ab && ab.addToCart > 0 ? Number(((ab.abandoned / ab.addToCart) * 100).toFixed(1)) : 0;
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
        revenueLocal: Number((revUSD * rate).toFixed(c.currency === 'JPY' || c.currency === 'KRW' ? 0 : 2)),
        orders: row?.orders || 0,
        avgCustomsHours: Number((row?.avgCustomsHours || c.avgCustomsHours).toFixed(1)),
        abandonmentRatePct: abandonRate
      };
    });

    const abandonmentByCountry = abandonAgg
      .filter((a) => countryMap.has(a._id))
      .map((a) => {
        const c = countryMap.get(a._id);
        const denom = Math.max(1, a.addToCart);
        return {
          code: a._id,
          name: c.name.en,
          avgShippingRatioPct: Number(((a.avgShippingRatio || 0) * 100).toFixed(1)),
          abandonmentRatePct: Number(((a.abandoned / denom) * 100).toFixed(1)),
          addToCart: a.addToCart,
          abandoned: a.abandoned,
          purchased: a.purchased
        };
      });

    // Global abandonment rate for KPI card
    const relevantAbandon = countryFilter
      ? abandonmentByCountry.filter((x) => x.code === countryFilter)
      : abandonmentByCountry;
    const sumCarts = relevantAbandon.reduce((s, x) => s + x.addToCart, 0);
    const sumAbandoned = relevantAbandon.reduce((s, x) => s + x.abandoned, 0);
    const overallAbandonPct = sumCarts > 0 ? Number(((sumAbandoned / sumCarts) * 100).toFixed(1)) : 0;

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

    const emailTimezonePerformance = emailPerfAgg.map((e) => ({
      segment: e._id ? 'Timezone-Optimized (09:30 Local)' : 'Generic Blast (VN Time)',
      isTimezoneOptimized: Boolean(e._id),
      total: e.total,
      openRatePct: e.total > 0 ? Number(((e.openedOrClicked / e.total) * 100).toFixed(1)) : 0,
      clickRatePct: e.total > 0 ? Number(((e.clicked / e.total) * 100).toFixed(1)) : 0
    }));

    res.json({
      filters: { days, country: countryFilter || 'all', category: categoryFilter || 'all', utmSource: utmFilter || 'all' },
      kpis: {
        totalRevenueUSD: Number((kpi.totalRevenueUSD || 0).toFixed(2)),
        totalOrders: kpi.totalOrders || 0,
        avgOrderValueUSD: Number((kpi.avgOrderValueUSD || 0).toFixed(2)),
        avgCustomsHours: Number((kpi.avgCustomsHours || 0).toFixed(1)),
        avgDeliveryDays: Number((((kpi.avgCustomsHours || 0) + (kpi.avgTransitHours || 0)) / 24).toFixed(1)),
        avgShippingRatioPct: Number(((kpi.avgShippingRatio || 0) * 100).toFixed(1)),
        abandonmentRatePct: overallAbandonPct
      },
      worldMap,
      abandonmentByCountry,
      customsByCountry: customsByCountryAgg.map((x) => ({
        code: x._id,
        name: countryMap.get(x._id)?.name?.en || x._id,
        avgCustomsHours: Number(x.avgCustomsHours.toFixed(1)),
        avgTransitDays: Number((x.avgTransitHours / 24).toFixed(1)),
        orders: x.orders
      })),
      customsByCarrier: customsByCarrierAgg.map((x) => ({
        carrier: x._id,
        carrierName: x.carrierName,
        avgCustomsHours: Number(x.avgCustomsHours.toFixed(1)),
        avgTransitDays: Number((x.avgTransitHours / 24).toFixed(1)),
        orders: x.orders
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
        paymentTamperAttempts: failedPaymentsCount,
        suspiciousBotClicks: suspiciousBotsCount,
        authAnomalyAlerts: bruteForceCount,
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
    const filter = { createdAt: { $gte: since } };

    if (req.query.country && req.query.country !== 'all') {
      filter.destinationCountry = String(req.query.country).toUpperCase();
    }
    if (req.query.category && req.query.category !== 'all') {
      filter['items.category'] = String(req.query.category);
    }
    if (req.query.utmSource && req.query.utmSource !== 'all') {
      filter['utm.source'] = String(req.query.utmSource);
    }

    const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
