-- ============================================================
-- 046_expanded_ai_providers.sql
-- WACRM AI Assistant Gemini, DeepSeek, OpenRouter Support
-- ============================================================

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_provider_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'groq', 'huggingface', 'gemini', 'deepseek', 'openrouter'));
