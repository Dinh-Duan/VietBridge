import assert from 'node:assert/strict';

const baseUrl = process.env.E2E_BASE_URL || 'http://127.0.0.1:5000';
const pageSize = 15;

async function signIn(role) {
  const password = `${role[0].toUpperCase()}${role.slice(1)}@123`;
  const response = await fetch(`${baseUrl}/api/auth/login/${role}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role}@vietbridge.vn`, password })
  });
  assert.equal(response.status, 200);
  return response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ');
}

async function requestOrders(cookie, params, status = 200) {
  const response = await fetch(`${baseUrl}/api/orders?${new URLSearchParams(params)}`, {
    headers: { Cookie: cookie }
  });
  assert.equal(response.status, status);
  return response.json();
}

for (const role of ['operator', 'admin']) {
  const cookie = await signIn(role);
  const first = await requestOrders(cookie, { page: 1, limit: pageSize });
  assert.equal(first.pagination.page, 1);
  assert.equal(first.orders.length, pageSize);
  assert(first.pagination.total > 100, 'Use the seeded database to cover orders past the old limit.');
  assert.equal(first.pagination.totalPages, Math.ceil(first.pagination.total / pageSize));

  const second = await requestOrders(cookie, { page: 2, limit: pageSize });
  const firstIds = new Set(first.orders.map((order) => order._id));
  assert.equal(second.pagination.page, 2);
  assert(second.orders.every((order) => !firstIds.has(order._id)), 'Adjacent pages must not repeat orders.');

  const last = await requestOrders(cookie, { page: first.pagination.totalPages + 1, limit: pageSize });
  assert.equal(last.pagination.page, first.pagination.totalPages);
  assert.equal(last.orders.length, first.pagination.total - (last.pagination.page - 1) * pageSize);
  assert(last.orders.every((order) => !firstIds.has(order._id)));

  const matched = await requestOrders(cookie, { page: 1, search: last.orders[0].orderNumber, limit: pageSize });
  assert.equal(matched.pagination.total, 1);
  assert.equal(matched.orders[0]._id, last.orders[0]._id);

  const empty = await requestOrders(cookie, { page: 3, search: 'no-such-vietbridge-order' });
  assert.deepEqual(empty.orders, []);
  assert.equal(empty.pagination.page, 1);
  assert.equal(empty.pagination.total, 0);

  const customs = await requestOrders(cookie, { page: 1, queue: 'customs', country: 'US' });
  assert(customs.orders.every((order) =>
    ['customs_clearance', 'cleared'].includes(order.status) && order.destinationCountry === 'US'
  ));
  assert.equal(customs.pagination.total, customs.orders.length);

  const legacy = await requestOrders(cookie, { limit: 3 });
  assert.equal(legacy.orders.length, 3);
  assert.equal(legacy.pagination, undefined);
  await requestOrders(cookie, { page: '0' }, 400);
  console.log(`${role}: ${first.pagination.total} orders, filtered totals, page boundaries and legacy requests verified.`);
}
