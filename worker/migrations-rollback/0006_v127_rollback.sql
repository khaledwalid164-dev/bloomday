-- Rollback for 0006_v127_perf_and_missing_tables.sql (drops ONLY 0006-owned objects).
DROP INDEX IF EXISTS idx_emo_user_ts;
DROP INDEX IF EXISTS idx_sync_changes_user_upd;
DROP INDEX IF EXISTS idx_applied_ops_user_ts;
DROP INDEX IF EXISTS idx_push_sub_user_ep;
DROP INDEX IF EXISTS idx_vault_chunks_created;
DROP INDEX IF EXISTS idx_push_outbox_status_upd;
DROP INDEX IF EXISTS idx_push_due_outbox_status_due;
DROP TABLE IF EXISTS sync_vault_chunks;
DROP TABLE IF EXISTS push_due_outbox;
