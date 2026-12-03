-- ============================================================
-- 044_ai_multilingual_toggle.sql
-- WACRM AI Assistant Multilingual / Language-Matching Control
-- Adds match_customer_language column to ai_configs (default true).
-- ============================================================

ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS match_customer_language BOOLEAN NOT NULL DEFAULT true;
