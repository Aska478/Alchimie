const db = require('../db/database');

const TOPIC_TITLE_MIN = 20;
const TOPIC_TITLE_MAX = 120;
const TOPIC_TITLE_DEFAULT = 60;

function integerSetting(key, fallback, minimum, maximum) {
  const value = Number.parseInt(db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key)?.value, 10);
  if (!Number.isInteger(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, value));
}

function getTopicTitleMaxLength() {
  return integerSetting('topic_title_max_length', TOPIC_TITLE_DEFAULT, TOPIC_TITLE_MIN, TOPIC_TITLE_MAX);
}

module.exports = {
  TOPIC_TITLE_DEFAULT,
  TOPIC_TITLE_MAX,
  TOPIC_TITLE_MIN,
  getTopicTitleMaxLength,
};
