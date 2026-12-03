import type { SupabaseClient } from '@supabase/supabase-js';
import { decrypt } from '@/lib/whatsapp/encryption';
import type { AiConfig, AiProvider } from './types';

const LEGACY_GROQ_MODEL_PREFIX = 'groq:';

interface AiConfigRow {
  provider: AiProvider;
  model: string;
  api_key: string;
  system_prompt: string | null;
  is_active: boolean;
  auto_reply_enabled: boolean;
  auto_reply_max_per_conversation: number;
  handoff_agent_id: string | null;
  embeddings_api_key: string | null;
  match_customer_language?: boolean;
}

const CONFIG_COLUMNS =
  'provider, model, api_key, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, embeddings_api_key, match_customer_language';

const FALLBACK_CONFIG_COLUMNS =
  'provider, model, api_key, system_prompt, is_active, auto_reply_enabled, auto_reply_max_per_conversation, handoff_agent_id, embeddings_api_key';

export function decodeStoredAiProvider(
  provider: AiProvider,
  model: string
): { provider: AiProvider; model: string } {
  if (provider === 'openai' && model.startsWith(LEGACY_GROQ_MODEL_PREFIX)) {
    return {
      provider: 'groq',
      model: model.slice(LEGACY_GROQ_MODEL_PREFIX.length),
    };
  }
  return { provider, model };
}

export function encodeLegacyGroqConfig(
  provider: AiProvider,
  model: string
): { provider: AiProvider; model: string } {
  if (provider !== 'groq') return { provider, model };
  return {
    provider: 'openai',
    model: `${LEGACY_GROQ_MODEL_PREFIX}${model}`,
  };
}

export function isProviderConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23514' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string' &&
    (error as { message: string }).message.includes('provider')
  );
}

/**
 * Load and decrypt the account's AI config for *use* (draft or
 * auto-reply). Returns `null` when there's no row or the master switch
 * (`is_active`) is off.
 */
export async function loadAiConfig(
  db: SupabaseClient,
  accountId: string,
  opts: { requireActive?: boolean } = {}
): Promise<AiConfig | null> {
  const { requireActive = true } = opts;
  let { data, error } = await db
    .from('ai_configs')
    .select(CONFIG_COLUMNS)
    .eq('account_id', accountId)
    .maybeSingle();

  if (error && (error.code === '42703' || error.code === 'PGRST204')) {
    const fallback = await db
      .from('ai_configs')
      .select(FALLBACK_CONFIG_COLUMNS)
      .eq('account_id', accountId)
      .maybeSingle();
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error) throw error;
  if (!data) return null;

  const row = data as AiConfigRow;
  if (requireActive && !row.is_active) return null;
  if (!row.api_key) return null;

  let embeddingsApiKey: string | null = null;
  if (row.embeddings_api_key) {
    try {
      embeddingsApiKey = decrypt(row.embeddings_api_key);
    } catch {
      console.error(
        `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY.`
      );
      embeddingsApiKey = null;
    }
  }

  const decoded = decodeStoredAiProvider(row.provider, row.model);

  return {
    provider: decoded.provider,
    model: decoded.model,
    apiKey: decrypt(row.api_key),
    systemPrompt: row.system_prompt,
    isActive: row.is_active,
    autoReplyEnabled: row.auto_reply_enabled,
    autoReplyMaxPerConversation: row.auto_reply_max_per_conversation,
    handoffAgentId: row.handoff_agent_id,
    embeddingsApiKey,
    matchCustomerLanguage: row.match_customer_language ?? true,
  };
}

/**
 * Load + decrypt just the embeddings key, independent of `is_active`.
 */
export async function loadEmbeddingsKey(
  db: SupabaseClient,
  accountId: string
): Promise<{ key: string | null; corrupt: boolean }> {
  const { data, error } = await db
    .from('ai_configs')
    .select('embeddings_api_key')
    .eq('account_id', accountId)
    .maybeSingle();
  if (error || !data?.embeddings_api_key) return { key: null, corrupt: false };
  try {
    return { key: decrypt(data.embeddings_api_key), corrupt: false };
  } catch {
    console.error(
      `[ai config] embeddings key for account ${accountId} could not be decrypted — check ENCRYPTION_KEY.`
    );
    return { key: null, corrupt: true };
  }
}
