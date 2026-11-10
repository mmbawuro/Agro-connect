const test = require('node:test');
const assert = require('node:assert/strict');

process.env.MYSQL_DATABASE ||= 'agro_connect_market';
process.env.MYSQL_USER ||= 'test';

const { queryPool } = require('../config/db');
const {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead
} = require('../controllers/notification-controller');
const { requireRole } = require('../middleware/require-auth');

function responseRecorder() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('notification pagination rejects invalid input before querying MySQL', async () => {
  const originalExecute = queryPool.execute;
  let queried = false;
  queryPool.execute = async () => {
    queried = true;
    return [[], []];
  };
  const response = responseRecorder();
  try {
    await listNotifications({ query: { page: '0' }, user: { id: '42' } }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }
  assert.equal(response.statusCode, 400);
  assert.equal(queried, false);
});

test('notification history and unread count are scoped to the signed-in user', async () => {
  const originalExecute = queryPool.execute;
  const calls = [];
  queryPool.execute = async (sql, parameters) => {
    calls.push({ sql, parameters });
    if (sql.includes('COUNT(*)')) {
      return [[{ total: '26', unreadCount: '2' }], []];
    }
    return [[{
      id: '90',
      inquiryId: '71',
      productId: '32',
      type: 'new_inquiry',
      message: 'A buyer sent an inquiry.',
      readAt: null,
      createdAt: new Date('2026-11-09T12:00:00Z')
    }, {
      id: '91',
      inquiryId: null,
      productId: '33',
      type: 'system',
      message: 'A new product is awaiting approval.',
      readAt: null,
      createdAt: new Date('2026-11-09T12:01:00Z')
    }], []];
  };
  const response = responseRecorder();
  try {
    await listNotifications({ query: { page: '2' }, user: { id: '42' } }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }
  assert.equal(response.statusCode, 200);
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /WHERE user_id = \?/);
  assert.deepEqual(calls[0].parameters, ['42']);
  assert.match(calls[1].sql, /WHERE user_id = \?/);
  assert.deepEqual(calls[1].parameters, ['42', 25, 25]);
  assert.equal(response.body.unreadCount, 2);
  assert.equal(response.body.pagination.totalPages, 2);
  assert.equal(response.body.notifications[0].href, '/seller/dashboard#seller-inquiry-71');
  assert.equal(response.body.notifications[0].title, 'New buyer inquiry');
  assert.equal(response.body.notifications[1].href, '/admin/dashboard#admin-product-management');
  assert.equal(response.body.notifications[1].title, 'Product awaiting review');
});

test('unread-only notification history returns unread items and their display titles', async () => {
  const originalExecute = queryPool.execute;
  const calls = [];
  queryPool.execute = async (sql, parameters) => {
    calls.push({ sql, parameters });
    if (sql.includes('COUNT(*)')) {
      return [[{ total: '40', unreadCount: '26' }], []];
    }
    return [[{
      id: '92',
      inquiryId: null,
      productId: '34',
      type: 'listing_approved',
      message: 'Your product has been approved.',
      readAt: null,
      createdAt: new Date('2026-11-09T12:02:00Z')
    }], []];
  };
  const response = responseRecorder();
  try {
    await listNotifications({
      query: { page: '1', unreadOnly: 'true' },
      user: { id: '42' }
    }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }
  assert.equal(response.statusCode, 200);
  assert.match(calls[1].sql, /WHERE user_id = \? AND read_at IS NULL/);
  assert.deepEqual(calls[1].parameters, ['42', 25, 0]);
  assert.equal(response.body.unreadCount, 26);
  assert.equal(response.body.pagination.total, 26);
  assert.equal(response.body.notifications[0].title, 'Product approved');
});

test('unread-only notification history rejects unsupported filter values before querying', async () => {
  const originalExecute = queryPool.execute;
  let queried = false;
  queryPool.execute = async () => {
    queried = true;
    return [[], []];
  };
  const response = responseRecorder();
  try {
    await listNotifications({
      query: { unreadOnly: 'yes' },
      user: { id: '42' }
    }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }
  assert.equal(response.statusCode, 400);
  assert.equal(queried, false);
});

test('marking a notification read requires ownership and returns the unread count', async () => {
  const originalExecute = queryPool.execute;
  const calls = [];
  queryPool.execute = async (sql, parameters) => {
    calls.push({ sql, parameters });
    return sql.includes('COUNT(*)')
      ? [[{ unreadCount: '3' }], []]
      : [{ affectedRows: 1 }, []];
  };
  const response = responseRecorder();
  try {
    await markNotificationRead({
      params: { id: 90 },
      user: { id: '42' }
    }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }
  assert.equal(calls[0].parameters[0], 90);
  assert.equal(calls[0].parameters[1], '42');
  assert.match(calls[0].sql, /WHERE id = \? AND user_id = \?/);
  assert.equal(response.body.unreadCount, 3);
});

test('another user cannot mark a notification as read', async () => {
  const originalExecute = queryPool.execute;
  const calls = [];
  queryPool.execute = async (sql, parameters) => {
    calls.push({ sql, parameters });
    return sql.startsWith('UPDATE')
      ? [{ affectedRows: 0 }, []]
      : [[], []];
  };
  const response = responseRecorder();
  try {
    await markNotificationRead({ params: { id: 90 }, user: { id: '99' } }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }
  assert.equal(response.statusCode, 404);
  assert.deepEqual(calls.map((call) => call.parameters), [[90, '99'], [90, '99']]);
});

test('mark all notifications read only updates the signed-in user', async () => {
  const originalExecute = queryPool.execute;
  let call;
  queryPool.execute = async (sql, parameters) => {
    call = { sql, parameters };
    return [{ affectedRows: 4 }, []];
  };
  const response = responseRecorder();
  try {
    await markAllNotificationsRead({ user: { id: '42' } }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }
  assert.match(call.sql, /WHERE user_id = \? AND read_at IS NULL/);
  assert.deepEqual(call.parameters, ['42']);
  assert.deepEqual(response.body, { unreadCount: 0 });
});

test('only customers and administrators can access the notification API', () => {
  for (const role of ['customer', 'admin']) {
    let continued = false;
    requireRole('customer', 'admin')(
      { user: { role }, accepts: () => false },
      responseRecorder(),
      () => { continued = true; }
    );
    assert.equal(continued, true);
  }
  const response = responseRecorder();
  requireRole('customer', 'admin')(
    { user: { role: 'guest' }, accepts: () => false },
    response,
    () => assert.fail('Unexpected unauthenticated continuation')
  );
  assert.equal(response.statusCode, 403);
});
