-- BloomDay v12.7.0 — Real-schema missing runtime tables & composite performance indexes (idempotent).
-- Column names verified against 0001..0005, worker/src/push-scheduler.mjs, and worker/src/vault-chunks.mjs:
--   * applied_ops timestamp column is `applied_at`
--   * sync_changes timestamp column is `created_at`
--   * emotional_checkins timestamp column is `created_at`
--   * push_due_outbox timestamp column is `updated_at`

CREATE TABLE IF NOT EXISTS push_due_outbox (
  outbox_key TEXT PRIMARY KEY,
  sub_id TEXT NOT NULL,
  reminder_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  last_error TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_vault_chunks (
  sync_id_hash TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  chunk_total INTEGER NOT NULL,
  chunk_data TEXT NOT NULL,
  chunk_sha256 TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (sync_id_hash, upload_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_push_due_outbox_status_due ON push_due_outbox(status, due_at ASC, outbox_key ASC);
CREATE INDEX IF NOT EXISTS idx_push_outbox_status_upd ON push_due_outbox(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_vault_chunks_created ON sync_vault_chunks(sync_id_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_push_sub_user_ep ON push_subscriptions(sync_id_hash, endpoint);
CREATE INDEX IF NOT EXISTS idx_applied_ops_user_ts ON applied_ops(sync_id_hash, applied_at);
CREATE INDEX IF NOT EXISTS idx_sync_changes_user_upd ON sync_changes(sync_id_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_emo_user_ts ON emotional_checkins(sync_id_hash, created_at DESC);
