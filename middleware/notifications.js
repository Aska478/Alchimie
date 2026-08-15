const { needsPageChrome } = require('../utils/request');
const { listNotifications, unreadNotificationCount } = require('../utils/notification-data');

function loadNotifications(req, res, next) {
  res.locals.recentNotifications = [];
  res.locals.unreadNotifications = 0;
  if (!req.user || !needsPageChrome(req)) return next();
  res.locals.unreadNotifications = unreadNotificationCount(req.user);
  res.locals.recentNotifications = listNotifications(req.user, 8);
  return next();
}

module.exports = { loadNotifications };
