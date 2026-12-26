CREATE TABLE IF NOT EXISTS user_understanding (
  sync_id_hash TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'ar',
  tz TEXT NOT NULL DEFAULT 'UTC',
  country_code TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  preferred_tone TEXT NOT NULL DEFAULT 'warm',
  emotional_baseline TEXT NOT NULL DEFAULT 'steady',
  peak_hours_json TEXT NOT NULL DEFAULT '[]',
  traits_json TEXT NOT NULL DEFAULT '[]',
  blocked_topics_json TEXT NOT NULL DEFAULT '[]',
  last_checkin_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS emotional_checkins (
  id TEXT PRIMARY KEY,
  sync_id_hash TEXT NOT NULL,
  day_key TEXT NOT NULL,
  emotion TEXT NOT NULL,
  intensity INTEGER NOT NULL DEFAULT 3,
  energy INTEGER,
  weather_temp REAL,
  weather_code INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_emo_user_created ON emotional_checkins(sync_id_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  sync_id_hash TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'webpush',
  endpoint TEXT NOT NULL DEFAULT '',
  p256dh TEXT NOT NULL DEFAULT '',
  auth TEXT NOT NULL DEFAULT '',
  telegram_chat_id TEXT NOT NULL DEFAULT '',
  tz TEXT NOT NULL DEFAULT 'UTC',
  lang TEXT NOT NULL DEFAULT 'ar',
  city TEXT NOT NULL DEFAULT '',
  reminders_json TEXT NOT NULL DEFAULT '[]',
  proactive_enabled INTEGER NOT NULL DEFAULT 1,
  quiet_start TEXT NOT NULL DEFAULT '23:00',
  quiet_end TEXT NOT NULL DEFAULT '07:30',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(sync_id_hash);

CREATE TABLE IF NOT EXISTS proactive_nudges (
  id TEXT PRIMARY KEY,
  sync_id_hash TEXT NOT NULL,
  nudge_key TEXT NOT NULL,
  channel TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  scheduled_day TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  UNIQUE(sync_id_hash, nudge_key, scheduled_day)
);
CREATE INDEX IF NOT EXISTS idx_nudges_day ON proactive_nudges(scheduled_day, sync_id_hash);
