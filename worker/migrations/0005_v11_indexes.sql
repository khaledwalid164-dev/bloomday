-- BloomDay v11 performance & privacy-erasure indexes (idempotent).
-- Verified schema names from 0001..0004:
--   * push_dispatch_slots uses `scheduled_day` (not `slot_day`)
--   * feedback table is named `feedback_items` (nullable `sync_id_hash`)
CREATE INDEX IF NOT EXISTS idx_push_updated_id ON push_subscriptions(updated_at, id);
CREATE INDEX IF NOT EXISTS idx_push_reminders_sync ON push_reminders_queue(sync_id_hash);
CREATE INDEX IF NOT EXISTS idx_push_slots_day ON push_dispatch_slots(scheduled_day);
CREATE INDEX IF NOT EXISTS idx_emo_user_created ON emotional_checkins(sync_id_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_items_created ON feedback_items(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_items_sync ON feedback_items(sync_id_hash);
