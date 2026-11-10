const { queryPool: pool } = require('../config/db');

const pageSize = 25;

function parsePage(query) {
  const page = query.page === undefined ? '1' : query.page;
  if (typeof page !== 'string' || !/^[1-9]\d{0,3}$/.test(page) || Number(page) > 1000) {
    return null;
  }
  return Number(page);
}

function notificationLink(notification) {
  if (notification.type === 'new_inquiry' && notification.inquiryId) {
    return `/seller/dashboard#seller-inquiry-${encodeURIComponent(notification.inquiryId)}`;
  }
  if (notification.type === 'inquiry_update' && notification.inquiryId) {
    return `/buyer/dashboard#buyer-inquiry-${encodeURIComponent(notification.inquiryId)}`;
  }
  if (['listing_approved', 'listing_rejected'].includes(notification.type) && notification.productId) {
    return `/seller/dashboard#seller-product-${encodeURIComponent(notification.productId)}`;
  }
  if (notification.type === 'system' && notification.productId) {
    return '/admin/dashboard#admin-product-management';
  }
  return null;
}

function notificationTitle(notification) {
  const titles = {
    new_inquiry: 'New buyer inquiry',
    inquiry_update: 'Seller response',
    listing_approved: 'Product approved',
    listing_rejected: 'Product rejected',
    system: 'Marketplace update'
  };
  if (notification.type === 'system' && notification.productId) {
    return 'Product awaiting review';
  }
  return titles[notification.type] || 'Marketplace notification';
}

async function listNotifications(req, res, next) {
  const page = parsePage(req.query);
  if (!page) {
    return res.status(400).json({ error: 'Page must be a positive whole number up to 1,000.' });
  }
  if (req.query.unreadOnly !== undefined && req.query.unreadOnly !== 'true') {
    return res.status(400).json({ error: 'Unread-only filter must be true when provided.' });
  }
  const unreadOnly = req.query.unreadOnly === 'true';

  try {
    const [[countRows], [notifications]] = await Promise.all([
      pool.execute(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(read_at IS NULL), 0) AS unreadCount
         FROM notifications
         WHERE user_id = ?`,
        [req.user.id]
      ),
      pool.execute(
        `SELECT id, inquiry_id AS inquiryId, product_id AS productId,
                type, message, read_at AS readAt, created_at AS createdAt
         FROM notifications
         WHERE user_id = ?${unreadOnly ? ' AND read_at IS NULL' : ''}
         ORDER BY created_at DESC, id DESC
         LIMIT ? OFFSET ?`,
        [req.user.id, pageSize, (page - 1) * pageSize]
      )
    ]);

    res.json({
      notifications: notifications.map((notification) => ({
        ...notification,
        title: notificationTitle(notification),
        href: notificationLink(notification)
      })),
      unreadCount: Number(countRows[0].unreadCount),
      pagination: {
        page,
        pageSize,
        total: Number(unreadOnly ? countRows[0].unreadCount : countRows[0].total),
        totalPages: Math.ceil(Number(unreadOnly ? countRows[0].unreadCount : countRows[0].total) / pageSize)
      }
    });
  } catch (error) {
    next(error);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    const [result] = await pool.execute(
      `UPDATE notifications
       SET read_at = CURRENT_TIMESTAMP
       WHERE id = ? AND user_id = ? AND read_at IS NULL`,
      [req.params.id, req.user.id]
    );

    if (result.affectedRows === 0) {
      const [ownedNotifications] = await pool.execute(
        'SELECT id, read_at AS readAt FROM notifications WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.id]
      );
      if (ownedNotifications.length === 0) {
        return res.status(404).json({ error: 'Notification was not found.' });
      }
      return res.json({ id: String(req.params.id), readAt: ownedNotifications[0].readAt });
    }

    const [[counts]] = await pool.execute(
      'SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    );
    res.json({ id: String(req.params.id), readAt: new Date().toISOString(), unreadCount: Number(counts.unreadCount) });
  } catch (error) {
    next(error);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    await pool.execute(
      'UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    );
    res.json({ unreadCount: 0 });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead
};
