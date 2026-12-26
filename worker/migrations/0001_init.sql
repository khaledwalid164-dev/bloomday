CREATE TABLE IF NOT EXISTS user_states (sync_id_hash TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, payload_json TEXT NOT NULL, lang TEXT, country_code TEXT, city TEXT);
CREATE INDEX IF NOT EXISTS idx_user_states_updated ON user_states(updated_at);
CREATE TABLE IF NOT EXISTS feedback_items (id TEXT PRIMARY KEY, sync_id_hash TEXT, lang TEXT NOT NULL DEFAULT 'ar', category TEXT NOT NULL, themes_json TEXT NOT NULL DEFAULT '[]', message TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_feedback_cat_created ON feedback_items(category, created_at);
CREATE TABLE IF NOT EXISTS ai_usage_daily (day_key TEXT NOT NULL, sync_id_hash TEXT NOT NULL, req_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day_key, sync_id_hash));
