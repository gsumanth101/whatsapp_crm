import { AiError, type ProviderResult } from '../types';
import { MAX_OUTPUT_TOKENS } from '../defaults';
import {
  mergeConsecutive,
  normalizeUsage,
  providerHttpError,
  toNetworkError,
  type ProviderArgs,
} from './shared';

const HUGGINGFACE_ROUTER_URL =
  'https://router.huggingface.co/hf-inference/v1/chat/completions';
const HUGGINGFACE_ALT_URL =
  'https://api-inference.huggingface.co/v1/chat/completions';

interface HuggingFaceResponse {
  choices?: { message?: { content?: string } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

/**
 * Call HuggingFace's OpenAI-compatible Chat Completions Inference API.
 * Supports any model published on Hugging Face (e.g. meta-llama/Llama-3.3-70B-Instruct,
 * deepseek-ai/DeepSeek-R1-Distill-Qwen-32B, mistralai/Mistral-7B-Instruct-v0.3, Qwen/Qwen2.5-72B-Instruct).
 */
export async function generateHuggingFace(
  args: ProviderArgs
): Promise<ProviderResult> {
  const { apiKey, model, systemPrompt, messages, timeoutMs } = args;

  const targetModel = model.trim() || 'meta-llama/Llama-3.3-70B-Instruct';
  const urlsToTry = [HUGGINGFACE_ROUTER_URL, HUGGINGFACE_ALT_URL];

  let lastError: unknown = null;

  for (const url of urlsToTry) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [
            { role: 'system', content: systemPrompt },
            ...mergeConsecutive(messages),
          ],
          max_tokens: MAX_OUTPUT_TOKENS,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        lastError = await providerHttpError('HuggingFace', res);
        if (res.status === 404 || res.status === 503) {
          // Model loading or router URL fallback
          continue;
        }
        throw lastError;
      }

      const data = (await res.json().catch(() => null)) as HuggingFaceResponse | null;
      const text = data?.choices?.[0]?.message?.content;
      if (!text || typeof text !== 'string' || !text.trim()) {
        throw new AiError('HuggingFace returned an empty response.', {
          code: 'empty_response',
        });
      }

      const usage = normalizeUsage({
        prompt: data?.usage?.prompt_tokens,
        completion: data?.usage?.completion_tokens,
        total: data?.usage?.total_tokens,
      });

      return { text, usage };
    } catch (err) {
      if (err instanceof AiError && (err.code === 'provider_error' || err.status === 503)) {
        lastError = err;
        continue;
      }
      throw err;
    }
  }

  throw (
    lastError ||
    new AiError(`HuggingFace model "${targetModel}" could not be reached.`, {
      code: 'provider_error',
    })
  );
}
