import type { AiConfig, ChatMessage } from '@/lib/ai/types';
import { generateReply } from '@/lib/ai/generate';
import { executeHybridRetrieval } from './hybrid-retriever';
import { buildProductionRAGSystemPrompt } from './system-prompt';
import type {
  ResponseType,
  SourceCitation,
  StructuredRAGResponse,
} from './types';
import type { SupabaseClient } from '@supabase/supabase-js';

// ============================================================
// Structured Response Generator & Citation Assembler
// ============================================================

export interface GenerateRAGResponseArgs {
  db: SupabaseClient;
  accountId: string;
  config: AiConfig;
  queryText: string;
  messages: ChatMessage[];
  mode?: 'draft' | 'auto_reply' | 'playground' | 'chat';
}

export async function generateStructuredRAGResponse(
  args: GenerateRAGResponseArgs
): Promise<StructuredRAGResponse> {
  const genStartTime = Date.now();
  const { db, accountId, config, queryText, messages, mode = 'chat' } = args;

  // 1. Execute Hybrid Retrieval & Intent Classification
  const retrieval = await executeHybridRetrieval({
    db,
    accountId,
    config,
    queryText,
    history: messages,
    topK: 6,
  });

  const { classification, results: retrievedContext, retrievalTimeMs } =
    retrieval;

  // 2. Build Production System Prompt
  const systemPrompt = buildProductionRAGSystemPrompt({
    userPrompt: config.systemPrompt,
    mode,
    retrievedContext,
    intent: classification.intent,
    matchCustomerLanguage: config.matchCustomerLanguage,
  });

  // 3. Call LLM
  const genResult = await generateReply({
    config,
    systemPrompt,
    messages,
  });

  const generationTimeMs = Date.now() - genStartTime;

  // 4. Build Structured Citations from Used Sources
  const citationsMap = new Map<string, SourceCitation>();

  for (const item of retrievedContext) {
    if (!citationsMap.has(item.sourceId)) {
      citationsMap.set(item.sourceId, {
        sourceId: item.sourceId,
        title: item.documentTitle,
        url: item.sourceUrl ?? null,
        page: item.pageNumber ?? null,
        section: item.section ?? null,
        relevanceScore: parseFloat(item.rerankScore.toFixed(3)),
      });
    }
  }

  const sources = Array.from(citationsMap.values());

  // 5. Determine Response Type & Confidence
  let type: ResponseType = 'knowledge_base';
  let confidence = classification.confidence;

  if (retrievedContext.length === 0) {
    if (classification.intent === 'GENERAL') {
      type = 'general';
      confidence = 0.9;
    } else {
      type = 'insufficient_context';
      confidence = 0.5;
    }
  } else if (classification.intent === 'GENERAL') {
    type = 'mixed';
  } else if (classification.isFollowUp) {
    type = 'conversational';
  }

  return {
    answer: genResult.text,
    type,
    confidence,
    sources,
    handoffNeeded: genResult.handoff,
    metadata: {
      intent: classification.intent,
      rewrittenQuery: classification.rewrittenQuery,
      retrievalCount: retrievedContext.length,
      retrievalTimeMs,
      generationTimeMs,
    },
  };
}
