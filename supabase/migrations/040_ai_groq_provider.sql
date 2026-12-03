-- ============================================================
-- 040_ai_groq_provider.sql — allow Groq as an AI reply provider.
--
-- The app-level provider adapter calls Groq through its OpenAI-
-- compatible Chat Completions endpoint. This migration only broadens
-- the existing check constraints; existing OpenAI/Anthropic rows are
-- unchanged.
-- ============================================================

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_provider_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'groq'));

ALTER TABLE ai_usage_log
  DROP CONSTRAINT IF EXISTS ai_usage_log_provider_check;

ALTER TABLE ai_usage_log
  ADD CONSTRAINT ai_usage_log_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'groq'));
