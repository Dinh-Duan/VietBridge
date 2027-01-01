// Run only against a disposable local USE_MEMORY_DB=true server with ENABLE_CHECKOUT_TEST_HOOKS=true.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = new URL(process.env.E2E_BASE_URL || 'http://127.0.0.1:5095');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
let checks = 0;
function check(condition, label) {
  assert.ok(condition, label);
  console.log('PASS', ++checks, label);
}

async function client(role, email, password) {
  let cookie = '';
  const api = async (path, body, method = body ? 'POST' : 'GET', expected = [200,201], fail = '') => {
    const res = await fetch(new URL('/api/' + path, base), {
      method,
      headers: { Cookie: cookie, 'Content-Type':'application/json', 'x-test-fail-stage':fail },
      body: body && JSON.stringify(body)
    });
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const data = await res.json();
    assert.ok(expected.includes(res.status), method + ' ' + path + ' returned ' + res.status + ' ' + data.message);
    return data;
  };
  await api('auth/login/' + role, {email,password});
  return api;
}

const admin = await client('admin','admin@vietbridge.vn','Admin@123');
const sweep = () => admin('orders/internal/recover-pending',{});
await sweep();
const buyer = await client('customer','buyer@vietbridge.com','Buyer@123');
const ops = await client('operator','operator@vietbridge.vn','Operator@123');
const seller = await client('seller','seller@vietbridge.vn','Seller@123');
const second = await client('seller','battrang.ceramic@vietbridge.vn','Seller@123');
const openRfqProductIds = new Set(
  ((await buyer('inquiries/mine')).inquiries || [])
    .filter((i) => ['open', 'quoted', 'accepted'].includes(i.status))
    .map((i) => String(i.productId?._id || i.productId))
);
const pick = async api => (await api('products/seller/mine')).products.find(p => p.isActive && p.stock >= 40 && p.tierPricing.length && !openRfqProductIds.has(String(p._id)));
const p = await pick(seller);
const other = await pick(second);
const stock = async (product = p) => (await buyer('products/' + product._id)).product.stock;
const line = (qty, product = p) => ({productId:product._id, qty});
const prepare = (items, extra = {}, expected) => buyer('orders/prepare-payment', {items,...extra}, 'POST', expected);
async function payload(items = [line(1)], extra = {}) {
  const {orderRef,timestamp,hmacSignature,serverTotalUSD} = await prepare(items,extra);
  return {items,...extra,orderRef,timestamp,hmacSignature,clientClaimedTotalUSD:serverTotalUSD,idempotencyKey:randomUUID()};
}
async function buy(items, extra, fail) {
  const body = await payload(items, extra);
  return (await buyer('orders/checkout',body,'POST',[201],fail)).order;
}
const path = (o, action) => 'orders/' + o._id + '/' + action;
const read = async o => (await buyer('orders/mine')).orders.find(x=>x._id===o._id);
const ready = (o, who = seller, expected) => who(path(o,'seller-ready'),{},'PATCH',expected);
const move = (o,status,expected) => ops(path(o,'status'),{status,note:'Test milestone'},'PATCH',expected);
const cancel = (o,who = buyer,body = {},expected,fail) => who(path(o,'cancel'),body,'POST',expected,fail);
const confirm = (o,expected) => buyer(path(o,'confirm-delivery'),{},'POST',expected);
const finance = async () => (await seller('payouts/seller/summary')).summary;
const affiliate = async () => (await admin('affiliates')).partners.find(x=>x.code==='KOL_US_CRAFT');
const claim = (o,reason,expected) => buyer('returns',{orderId:o._id,reason,description:'Audit claim '+o.orderNumber},'POST',expected);
const refund = (c,amount) => ops('returns/'+c._id,{status:'refunded',refundedAmountUSD:amount},'PATCH');
const initial = await stock();
const first = await prepare([line(5)]);
const split = await prepare([line(2),line(3)]);
check(first.quote.pricing.subtotalUSD === split.quote.pricing.subtotalUSD && split.quote.items.length===1, 'Duplicate lines share a tier');
for (const qty of [0, 1.5, -1, 201]) await prepare([line(qty)],{},[400]);
await prepare([line(initial),line(1)],{},[400]);
check(await stock()===initial,'Invalid quantities rejected before checkout');
const badAddress = await payload([line(1)],{countryCode:'DE'});
await buyer('orders/checkout',badAddress,'POST',[400]);
check(await stock()===initial,'No fallback to a different country');
const mixed = await buy([line(2),line(1,other)], {incoterms:'DAP'});
const otherAfter = await stock(other);
await move(mixed,'delivered',[400]);
await ready(mixed);
const pending = await cancel(mixed, buyer, {}, [202], 'cancel_notify_seller');
await ready(mixed,second,[409]);
await move(mixed,'customs_clearance',[400]);
const preSweepSellerReq = (await seller('notifications')).notifications.filter(n => n.title.includes(mixed.orderNumber) && n.title.startsWith('Đang chờ duyệt hủy'));
await Promise.all([sweep(), sweep()]);
const postSweepSellerReq = (await seller('notifications')).notifications.filter(n => n.title.includes(mixed.orderNumber) && n.title.startsWith('Đang chờ duyệt hủy'));
const postSweepBuyerReq = (await buyer('notifications')).notifications.filter(n => n.title.includes(mixed.orderNumber) && n.title.startsWith('Đang chờ duyệt hủy'));
check(pending.order.cancellation.state==='requested' && await stock()===initial-2 &&
  preSweepSellerReq.length===0 && postSweepSellerReq.length===1 && postSweepBuyerReq.length===1 &&
  (await read(mixed)).cancellation.notificationPending===false,
  'Partial handover pauses for Ops without restock and recovers missing seller notice');
const recall = (who, request, canRecall, expected) => who(path(mixed,'recall'), {
  requestedAt: request.order.cancellation.requestedAt, canRecall
}, 'PATCH', expected);
await recall(second, pending, true, [403]);
await recall(seller, pending, false);
check((await seller('orders/seller')).orders.find(o => o._id === mixed._id).canRecall === false,
  'Only a workshop that handed over goods reports recall availability');
await cancel(mixed,ops,{decision:'decline',reason:'Continue delivery'},[202],'cancel_notify');
const preSweepDecline = (await seller('notifications')).notifications.filter(n => n.title.includes(mixed.orderNumber) && n.title.startsWith('Yêu cầu hủy bị từ chối'));
await Promise.all([sweep(), sweep()]);
const postSweepDeclineSeller = (await seller('notifications')).notifications.filter(n => n.title.includes(mixed.orderNumber) && n.title.startsWith('Yêu cầu hủy bị từ chối'));
const postSweepDeclineBuyer = (await buyer('notifications')).notifications.filter(n => n.title.includes(mixed.orderNumber) && n.title.startsWith('Yêu cầu hủy bị từ chối'));
check(preSweepDecline.length===0 && postSweepDeclineSeller.length===1 && postSweepDeclineBuyer.length===1 &&
  (await read(mixed)).cancellation.notificationPending===false,
  'Decline notice recovers exactly once after notification failure');
await ready(mixed,second);
const retry = await cancel(mixed);
await recall(seller, pending, true, [409]);
await Promise.all([recall(seller, retry, true), recall(second, retry, true)]);
const queueOrder = (await ops('orders?status=cancel_requested')).orders.find(o => o._id === mixed._id);
check(queueOrder.cancellation.recallResponses.length === 2 && queueOrder.cancellation.recallResponses.every(r => r.canRecall),
  'Ops sees independent responses for the current cancellation only');
await cancel(mixed,ops,{decision:'approve'},[400]);
const approved = await cancel(mixed,ops,{decision:'approve',inventoryConfirmed:true});
const cancelledRow = (await ops('orders?search=' + mixed.orderNumber)).orders.find(o => o._id === mixed._id);
check(approved.order.status==='cancelled' && approved.order.cancellation.refundUSD===mixed.totalUSD && approved.order.payment.status==='succeeded' &&
  cancelledRow?.refundedUSD === mixed.totalUSD && cancelledRow?.netUSD === 0,'DAP cancellation refunds actual payment once and zeros netUSD in Ops/Admin queue');
check(await stock()===initial && await stock(other)===otherAfter+1,'Both warehouses restored after inspection');
for (const who of [buyer,seller,second]) {
  const list = (await who('notifications')).notifications.filter(n=>n.title.includes(mixed.orderNumber) && n.title.startsWith('Đã hủy'));
  check(list.length===1,'Unique final cancellation notice for ' + (who===buyer?'buyer':who===seller?'seller':'second workshop'));
}
const voided = await buyer('documents/verify/'+mixed.documentNumber);
await buyer('documents/'+mixed.documentNumber+'/pdf',undefined,'GET',[410]);
check(voided.cancelled && !voided.canDownload,'Existing document marked void');
const noDoc = await buy(undefined,{},'document_sign');
await cancel(noDoc);
await buyer('documents/verify/'+noDoc.orderNumber.replace('VB-','INV-'),undefined,'GET',[409]);
check(!(await read(noDoc)).documentNumber,'Cannot lazily issue documents after cancellation');

const code='LIFE'+Date.now().toString().slice(-7);
await admin('pricing/vouchers',{code,discountType:'fixed_usd',discountValue:1,minOrderUSD:0,maxUses:1});
const before = await affiliate();
for (const fail of ['cancel_stock','cancel_voucher','cancel_notify']) {
  const o = await buy([line(2)],{voucherCode:code,affiliateCode:before.code});
  await cancel(o,buyer,{},[202],fail);
  await Promise.all([sweep(),sweep()]);
  await cancel(o,buyer,{},[400]);
  const final = await read(o);
  const voucher = (await admin('pricing/vouchers/all')).vouchers.find(v=>v.code===code);
  const after = await affiliate();
  const notices = (await seller('notifications')).notifications.filter(n=>n.title.includes(o.orderNumber) && n.title.startsWith('Đã hủy'));
  check(final.cancellation.state==='completed' && final.cancellation.refundUSD===o.totalUSD &&
    await stock()===initial && voucher.usedCount===0 && after.conversions===before.conversions &&
    after.commissionUSD===before.commissionUSD && notices.length===1,'Resume exactly once after '+fail);
}

const shipment = await buy([line(1)],{affiliateCode:before.code},'document_sign');
for (const state of ['paid','delivered','pending_payment','in_transit','packed']) await move(shipment,state,[400]);
check((await read(shipment)).timeline.length===1,'No duplicate or skipped milestones');
await ready(shipment);
await move(shipment,'customs_clearance',[400]);
await buyer(path(shipment,'retry-post-actions'),{});
await move(shipment,'customs_clearance');
await cancel(shipment,buyer,{},[400]);
await cancel(shipment,ops,{},[400]);
await claim(shipment,'wrong_item',[400]);
const issue = (await claim(shipment,'customs_issue')).returnRequest;
await refund(issue,1);
const drillPartial = (await admin('analytics/drilldown?days=30')).orders.find(o => o._id === shipment._id);
check(drillPartial && drillPartial.refundedUSD === 1 &&
  drillPartial.netUSD === Number((shipment.totalUSD - 1).toFixed(2)),
  'BI drill-down exposes collected, refunded, and net amounts');
await move(shipment,'cleared');
await confirm(shipment,[400]);
await move(shipment,'in_transit');
await move(shipment,'paid',[400]);
await move(shipment,'lost',[400]);
await move(shipment,'cancelled',[400]);
await cancel(shipment,buyer,{},[400]);
const partial = await finance();
const remainder = (await claim(shipment,'shipment_issue')).returnRequest;
await refund(remainder,remainder.requestedRefundUSD);
const full = await finance();
check(full.escrowOrdersCount===partial.escrowOrdersCount-1 && full.pendingEscrowNetUSD < partial.pendingEscrowNetUSD &&
  full.availableBalanceUSD===partial.availableBalanceUSD,'Full refund closes financial escrow before delivery');
check((await affiliate()).commissionUSD===before.commissionUSD,'Affiliate reverses cumulative refunds');
await confirm(shipment,[400]);
await move(shipment,'lost');
await move(shipment,'delivered',[400]);
const dashAfterLoss = await admin('analytics/dashboard?days=30');
const drillAfterLoss = (await admin('analytics/drilldown?days=30')).orders.find(o => o._id === shipment._id);
check((await read(shipment)).status==='lost' && await stock()===initial-1 &&
  !drillAfterLoss && dashAfterLoss.securityMonitor.lostOrdersCount >= 1,
  'Loss closes without fictitious delivery or restock and is excluded from active BI orders');
const queue = await admin('returns?limit=1&page=500');
check(queue.returns.length===1 && queue.pagination.page===queue.pagination.totalPages && queue.pagination.total>=2,'Admin returns pagination');
const stale = (await seller('products/seller/mine')).products.find(i=>i._id===p._id);
const sale = await buy([line(2)]);
await seller('products/'+p._id,{stock:initial,stockVersion:stale.__v},'PUT',[409]);
await seller('products/'+p._id,{stockDelta:10},'PUT');
check(await stock()===stale.stock+8,'Stock changes use current quantities');
await cancel(sale,ops);
const rfq = (await buyer('inquiries',{productId:p._id,requestedQty:10,incoterms:'DAP'})).inquiry;
const quote = expected => seller('inquiries/'+rfq._id+'/quote',{quotedUnitPriceUSD:12},'PATCH',expected);
await quote();
await buyer('inquiries/'+rfq._id+'/respond',{decision:'accepted'},'PATCH');
await quote([409]);
const terms={acceptedInquiryId:rfq._id,incoterms:'DAP'};
await prepare([line(1)],terms,[400]);
await prepare([line(10),line(1,other)],terms,[400]);
await prepare([line(10)],{...terms,incoterms:'DDP'},[400]);
await prepare([line(10)],{...terms,countryCode:'DE'},[400]);
const initialRFQStock=await stock();
const deals=await Promise.all([payload([line(10)],terms),payload([line(10)],terms)]);
const placed=await Promise.all(deals.map(d=>buyer('orders/checkout',d,'POST',[201,400,409])));
const winner=placed.findIndex(d=>d.order);
check(placed.filter(d=>d.order).length===1 && await stock()===initialRFQStock-10,'Single-use RFQ survives simultaneous checkouts');
const replay=await buyer('orders/checkout',deals[winner]);
check(replay.idempotentReplay && replay.order._id===placed[winner].order._id,'RFQ replay returns same order');
await prepare([line(10)],terms,[400]);
check((await buyer('inquiries/mine')).inquiries.find(i=>i._id===rfq._id).status==='converted','RFQ linked to its order');
await buyer('auth/register',{name:'Test Buyer',email:randomUUID()+'@vietbridge.test',password:'Test@123456'});
const review = async () => (await buyer('products/'+p._id+'/reviews',{rating:4,comment:'Test verification'})).review.verifiedPurchase;
const real = await buy([line(1)],{shippingAddress:{fullName:'Test Buyer',country:'US',street:'Sample Street',city:'New York',postalCode:'10001',phone:'123456789'}});
check(!await review(),'Paid alone does not verify a review');
await ready(real);
for (const status of ['customs_clearance','cleared','in_transit']) await move(real,status);
await confirm(real);
check(await review(),'Delivered order verifies review');
console.log('ALL '+checks+' LIFECYCLE CHECKS PASSED');
