-- ============================================================
-- 045_huggingface_provider.sql
-- WACRM AI Assistant HuggingFace & Expanded Provider Support
-- Adds 'huggingface' to ai_configs_provider_check constraint.
-- ============================================================

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_provider_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'groq', 'huggingface'));
