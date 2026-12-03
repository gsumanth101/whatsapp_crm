import {
  AiError,
  type AiConfig,
  type AiUsage,
  type ChatMessage,
  type GenerateResult,
} from './types';
import { HANDOFF_SENTINEL, aiRequestTimeoutMs } from './defaults';
import { generateOpenAi } from './providers/openai';
import { generateAnthropic } from './providers/anthropic';
import { generateGroq } from './providers/groq';
import { generateHuggingFace } from './providers/huggingface';
import { generateGemini } from './providers/gemini';
import { generateDeepSeek } from './providers/deepseek';
import { generateOpenRouter } from './providers/openrouter';
import { formatWhatsAppMarkdown } from '@/lib/whatsapp/format';

export interface GenerateArgs {
  config: AiConfig;
  /** Fully-built system prompt (see `buildSystemPrompt`). */
  systemPrompt: string;
  /** Recent conversation turns, oldest first. */
  messages: ChatMessage[];
}

/**
 * Generate the next reply from the account's configured provider.
 * Dispatches to OpenAI, Anthropic, Groq, HuggingFace, Gemini, DeepSeek, or OpenRouter.
 */
export async function generateReply(
  args: GenerateArgs
): Promise<GenerateResult> {
  const { config, systemPrompt, messages } = args;
  const timeoutMs = aiRequestTimeoutMs();
  const providerArgs = {
    apiKey: config.apiKey,
    model: config.model,
    systemPrompt,
    messages,
    timeoutMs,
  };

  let result: { text: string; usage: AiUsage | null };
  switch (config.provider) {
    case 'openai':
      result = await generateOpenAi(providerArgs);
      break;
    case 'anthropic':
      result = await generateAnthropic(providerArgs);
      break;
    case 'groq':
      result = await generateGroq(providerArgs);
      break;
    case 'huggingface':
      result = await generateHuggingFace(providerArgs);
      break;
    case 'gemini':
      result = await generateGemini(providerArgs);
      break;
    case 'deepseek':
      result = await generateDeepSeek(providerArgs);
      break;
    case 'openrouter':
      result = await generateOpenRouter(providerArgs);
      break;
    default:
      throw new AiError(`Unsupported AI provider: ${config.provider}`, {
        code: 'unsupported_provider',
        status: 400,
      });
  }

  return parseGeneration(result.text, result.usage);
}

/**
 * Split the raw model output into `{ text, handoff, usage }`.
 * Automatically sanitizes Markdown double asterisks (**text**) into WhatsApp single bold (*text*).
 */
export function parseGeneration(
  raw: string,
  usage: AiUsage | null = null
): GenerateResult {
  const handoff = raw.includes(HANDOFF_SENTINEL);
  const text = formatWhatsAppMarkdown(
    raw.split(HANDOFF_SENTINEL).join('').trim()
  );
  return { text, handoff, usage };
}
