const express = require('express');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { canAccessBlackTopics } = require('../utils/points');
const { listNotifications, unreadNotificationCount } = require('../utils/notification-data');
const { publishNotification } = require('../utils/realtime');

const router = express.Router();

function notificationDestination(user, notificationId) {
  const notification = db.prepare(
    `SELECT notifications.*, threads.is_black, threads.deleted_at AS thread_deleted_at,
      posts.deleted_at AS post_deleted_at,
      CAST(((SELECT COUNT(*) FROM posts position
        WHERE position.thread_id = notifications.thread_id
          AND position.deleted_at IS NULL AND position.id <= notifications.post_id) + 19) / 20 AS INTEGER) AS page
     FROM notifications JOIN threads ON threads.id = notifications.thread_id
     JOIN posts ON posts.id = notifications.post_id
     WHERE notifications.id = ? AND notifications.user_id = ?`
  ).get(notificationId, user.id);
  if (!notification || notification.thread_deleted_at || notification.post_deleted_at) return null;
  if (notification.is_black && !canAccessBlackTopics(user)) return null;
  return { notification, url: `/t/${notification.thread_id}?page=${notification.page || 1}#post-${notification.post_id}` };
}

router.get('/notifications/fragment', requireAuth, (req, res) => {
  const recentNotifications = listNotifications(req.user, 8);
  const unreadNotifications = unreadNotificationCount(req.user);
  res.render('partials/notification-list', { recentNotifications, unreadNotifications }, (error, html) => {
    if (error) return res.status(500).json({ error: 'Notifications indisponibles.' });
    return res.json({ html, unreadNotifications });
  });
});

router.post('/notifications/lues', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);
  publishNotification(req.user.id);
  return res.json({ ok: true, unreadNotifications: 0 });
});

router.post('/notifications/:id/ouvrir', requireAuth, (req, res) => {
  const destination = notificationDestination(req.user, req.params.id);
  if (!destination) return res.status(404).render('error', { message: 'Notification introuvable.', statusCode: 404 });
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(destination.notification.id, req.user.id);
  publishNotification(req.user.id);
  return res.redirect(destination.url);
});

router.post('/notifications/:id/supprimer', requireAuth, (req, res) => {
  const result = db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'Notification introuvable.' });
  const unreadNotifications = unreadNotificationCount(req.user);
  publishNotification(req.user.id);
  return res.json({ ok: true, unreadNotifications });
});

module.exports = router;
