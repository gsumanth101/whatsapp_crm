// ============================================================
// Shared types for the AI reply assistant (bring-your-own-key).
//
// Supports OpenAI, Anthropic, Groq, HuggingFace, Gemini, DeepSeek, OpenRouter.
// ============================================================

export const AI_PROVIDERS = [
  'openai',
  'anthropic',
  'groq',
  'huggingface',
  'gemini',
  'deepseek',
  'openrouter',
] as const;

export type AiProvider = (typeof AI_PROVIDERS)[number];

export function isAiProvider(value: unknown): value is AiProvider {
  return (
    typeof value === 'string' && AI_PROVIDERS.includes(value as AiProvider)
  );
}

/**
 * Account AI setup, decrypted and ready to use.
 */
export interface AiConfig {
  provider: AiProvider;
  model: string;
  apiKey: string;
  systemPrompt: string | null;
  isActive: boolean;
  autoReplyEnabled: boolean;
  autoReplyMaxPerConversation: number;
  handoffAgentId: string | null;
  embeddingsApiKey: string | null;
  /** Whether the AI assistant automatically detects and responds in the customer's exact language/script (e.g. Telugu, Tanglish, Hindi, Spanish). Defaults to true. */
  matchCustomerLanguage?: boolean;
}

/** A single conversation turn in the shape all providers accept. */
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Token counts for one provider call. */
export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

/** Raw text + usage a provider adapter returns before handoff parsing. */
export interface ProviderResult {
  text: string;
  usage: AiUsage | null;
}

/** Outcome of a generation call. */
export interface GenerateResult {
  text: string;
  handoff: boolean;
  usage: AiUsage | null;
}

/** Typed error for every AI failure mode. */
export class AiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(message: string, opts: { code?: string; status?: number } = {}) {
    super(message);
    this.name = 'AiError';
    this.code = opts.code ?? 'ai_error';
    this.status = opts.status ?? 502;
  }
}
