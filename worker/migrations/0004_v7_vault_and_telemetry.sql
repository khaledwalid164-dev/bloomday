CREATE TABLE IF NOT EXISTS sync_vaults (
  sync_id_hash TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1,
  schema_version INTEGER NOT NULL DEFAULT 7,
  envelope_json TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS developer_telemetry (
  sync_id_hash TEXT PRIMARY KEY,
  short_id TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT '',
  section_seconds_json TEXT NOT NULL DEFAULT '{}',
  last_active_at INTEGER NOT NULL,
  is_online INTEGER NOT NULL DEFAULT 0,
  platform TEXT NOT NULL DEFAULT 'web',
  app_version TEXT NOT NULL DEFAULT '7.0.0',
  lang TEXT NOT NULL DEFAULT 'ar',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dev_telemetry_active ON developer_telemetry(last_active_at DESC);
