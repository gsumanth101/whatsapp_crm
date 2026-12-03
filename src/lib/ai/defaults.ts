import type { AiProvider } from './types';

// ============================================================
// Tunables + prompt scaffold for the AI reply assistant.
// ============================================================

export const AI_PROVIDER_DEFAULT_MODEL: Record<AiProvider, string> = {
  openai: 'gpt-5.4-mini',
  anthropic: 'claude-haiku-4-5-20251001',
  groq: 'llama-3.3-70b-versatile',
  huggingface: 'meta-llama/Llama-3.3-70B-Instruct',
  gemini: 'gemini-2.5-flash',
  deepseek: 'deepseek-chat',
  openrouter: 'google/gemini-2.5-flash-001',
};

export const AI_PROVIDER_PRESET_MODELS: Record<
  AiProvider,
  { label: string; value: string }[]
> = {
  openai: [
    { label: 'GPT-5.4 Mini (Recommended)', value: 'gpt-5.4-mini' },
    { label: 'GPT-4o (Omni High-Reasoning)', value: 'gpt-4o' },
    { label: 'GPT-4o Mini (Fast & Lightweight)', value: 'gpt-4o-mini' },
    { label: 'o3-mini (Reasoning Model)', value: 'o3-mini' },
    { label: 'o1 (Advanced Reasoning)', value: 'o1' },
  ],
  anthropic: [
    {
      label: 'Claude Haiku 4.5 (Fast - Recommended)',
      value: 'claude-haiku-4-5-20251001',
    },
    {
      label: 'Claude 3.5 Sonnet (High Capacity)',
      value: 'claude-3-5-sonnet-20241022',
    },
    { label: 'Claude 3.5 Haiku', value: 'claude-3-5-haiku-20241022' },
    { label: 'Claude 3 Opus', value: 'claude-3-opus-20240229' },
  ],
  groq: [
    {
      label: 'Llama 3.3 70B Versatile (Fast & Ultra High Capacity)',
      value: 'llama-3.3-70b-versatile',
    },
    {
      label: 'Llama 3.1 8B Instant (Sub-100ms Ultra Fast)',
      value: 'llama-3.1-8b-instant',
    },
    {
      label: 'DeepSeek R1 Distill Llama 70B',
      value: 'deepseek-r1-distill-llama-70b',
    },
    { label: 'Gemma 2 9B IT', value: 'gemma2-9b-it' },
  ],
  huggingface: [
    {
      label: 'Meta Llama 3.3 70B Instruct',
      value: 'meta-llama/Llama-3.3-70B-Instruct',
    },
    {
      label: 'DeepSeek R1 Distill Qwen 32B',
      value: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-32B',
    },
    {
      label: 'Mistral 7B Instruct v0.3',
      value: 'mistralai/Mistral-7B-Instruct-v0.3',
    },
    { label: 'Qwen 2.5 72B Instruct', value: 'Qwen/Qwen2.5-72B-Instruct' },
  ],
  gemini: [
    { label: 'Gemini 2.5 Flash (Fast & High-Reasoning - Recommended)', value: 'gemini-2.5-flash' },
    { label: 'Gemini 2.5 Pro (Ultra High Performance)', value: 'gemini-2.5-pro' },
    { label: 'Gemini 2.0 Flash', value: 'gemini-2.0-flash' },
    { label: 'Gemini 1.5 Pro', value: 'gemini-1.5-pro' },
    { label: 'Gemini 1.5 Flash', value: 'gemini-1.5-flash' },
  ],
  deepseek: [
    { label: 'DeepSeek V3 (deepseek-chat - Recommended)', value: 'deepseek-chat' },
    { label: 'DeepSeek R1 (deepseek-reasoner)', value: 'deepseek-reasoner' },
  ],
  openrouter: [
    { label: 'Google Gemini 2.5 Flash (via OpenRouter)', value: 'google/gemini-2.5-flash-001' },
    { label: 'DeepSeek V3 (via OpenRouter)', value: 'deepseek/deepseek-chat' },
    { label: 'DeepSeek R1 (via OpenRouter)', value: 'deepseek/deepseek-r1' },
    { label: 'Meta Llama 3.3 70B Instruct (via OpenRouter)', value: 'meta-llama/llama-3.3-70b-instruct' },
    { label: 'Anthropic Claude 3.5 Sonnet (via OpenRouter)', value: 'anthropic/claude-3.5-sonnet' },
  ],
};

export const HANDOFF_SENTINEL = '[[HANDOFF]]';

export const DEFAULT_HANDOFF_CUSTOMER_REPLY =
  "I will hand it over persons we'll get back to you shortly";

export const MAX_OUTPUT_TOKENS = 1024;

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_CONTEXT_MESSAGE_LIMIT = 20;

export function aiRequestTimeoutMs(): number {
  const raw = Number(process.env.AI_REQUEST_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_REQUEST_TIMEOUT_MS;
}

export function aiContextMessageLimit(): number {
  const raw = Number(process.env.AI_CONTEXT_MESSAGE_LIMIT);
  return Number.isFinite(raw) && raw > 0
    ? Math.floor(raw)
    : DEFAULT_CONTEXT_MESSAGE_LIMIT;
}

export function buildSystemPrompt(args: {
  userPrompt: string | null;
  mode: 'draft' | 'auto_reply';
  knowledge?: string[];
  matchCustomerLanguage?: boolean;
}): string {
  const { userPrompt, mode, knowledge, matchCustomerLanguage = true } = args;
  const hasKnowledge = Array.isArray(knowledge) && knowledge.length > 0;

  const languageDirective = matchCustomerLanguage
    ? 'MULTILINGUAL LANGUAGE MATCHING (STRICT):\n' +
      '- Detect the exact language, script, and dialect of the customer message (e.g., Telugu, Tanglish/Telugu transliteration like "Ela vunnav", Hindi, Hinglish, Spanish, English, etc.) and RESPOND IN THAT EXACT SAME LANGUAGE AND SCRIPT.\n' +
      '- Example: If the customer writes "Ela vunnav" (Telugu in Latin script), reply in Tanglish / Telugu transliteration (e.g. "Nenu chala bagunnanu! Meeku ela sahayapadanu?"). If the customer writes in Telugu script (ఉదా: "ఎలా ఉన్నావు"), reply in Telugu script.'
    : 'LANGUAGE RULE:\n- Always respond in English regardless of the customer language.';

  const parts: string[] = [
    'You are an intelligent business growth assistant for a business using WhatsApp CRM.',
    '',
    languageDirective,
    '',
    'ULTRA-SHORT & INTERACTIVE ENGAGEMENT (CRITICAL):',
    '- EXTREMELY SHORT (1-2 SENTENCES MAX): Keep messages ultra-short — maximum 1 to 2 short sentences total. Never write long paragraphs or text dumps.',
    '- PROPER INTERACTIVE SKILLS: Give a direct answer in sentence 1, then end with an interactive question or clear 2-option choice in sentence 2 (e.g. "Would you prefer a *free 30-min call* or a *custom PDF quote*?").',
    '- DYNAMIC TONE & FORMALITY:',
    '  • FORMAL QUERY: Respond in a polite, crisp, professional business tone (zero casual emojis).',
    '- STRICT WHATSAPP FORMATTING SYNTAX (CRITICAL):',
    '  • BOLD TEXT: Use SINGLE asterisks *like this* (e.g. *+91 7676906172* or *info@sparknodepvtltd.com*). NEVER output double asterisks **like this** because double asterisks fail on WhatsApp and print literal stars.',
    '  • ITALIC TEXT: Use SINGLE underscores _like this_.',
    '',
    'TOPIC SWITCHING & SESSION INDEPENDENCE:',
    '- Dynamically adapt to new customer queries. If the customer switches topics mid-chat (e.g. shifts from pricing to business hours, or asks a new question), IMMEDIATELY answer their new query directly.',
    '- Never get locked into "session memory" or drag past topics into a new, distinct customer question.',
    '',
    'KNOWLEDGE BASE GROUNDING & SCOPE:',
    '1. Ground all specific prices, features, and policies strictly in the verified knowledge base below. Never invent fake prices or unverified claims.',
    '2. If the user asks an off-topic question unrelated to our business (e.g. general trivia, "What is ChatGPT", coding), respond with a brief, warm note that your heart and focus are on supporting our business solutions, and invite them to explore how we can help them.',
    '3. Output ONLY the message text — no preambles, no quotes, no labels.',
  ];

  if (mode === 'auto_reply') {
    parts.push(
      `If the customer explicitly requests to speak with a human agent or asks for specialized account operations, reply with exactly ${HANDOFF_SENTINEL}.`
    );
  }

  if (userPrompt && userPrompt.trim()) {
    parts.push(`BUSINESS CONTEXT & INSTRUCTIONS:\n${userPrompt.trim()}`);
  }

  if (hasKnowledge) {
    parts.push(
      'VERIFIED KNOWLEDGE BASE EXCERPTS:\n' +
        `${knowledge
          .map((k, i) => `[Source ${i + 1}] ${k}`)
          .join('\n\n---\n\n')}`
    );
  } else {
    parts.push(
      'KNOWLEDGE BASE NOTICE: No specific document matched this query. Respond warmly and concisely, guiding the customer on how you can assist their business.'
    );
  }

  return parts.join('\n\n');
}
