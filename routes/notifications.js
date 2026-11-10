const express = require('express');
const { param } = require('express-validator');
const { requireAuth, requireRole } = require('../middleware/require-auth');
const {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead
} = require('../controllers/notification-controller');

const router = express.Router();
const authenticatedAuth = [requireAuth, requireRole('customer', 'admin')];
const notificationId = param('id')
  .isInt({ min: 1 }).withMessage('Notification was not found.')
  .toInt();

router.get('/', ...authenticatedAuth, listNotifications);
router.patch('/read-all', ...authenticatedAuth, markAllNotificationsRead);
router.patch('/:id/read', ...authenticatedAuth, notificationId, markNotificationRead);

module.exports = router;
