import type { SupabaseClient } from '@supabase/supabase-js';
import type { AiConfig, ChatMessage } from '@/lib/ai/types';
import { VectorStore } from './vector-store';
import { EmbeddingService } from './embedding-service';
import { QueryProcessor } from './query-processor';
import { Reranker } from './reranker';
import type { QueryClassification, RerankResult } from './types';

// ============================================================
// Hybrid Retriever Pipeline
// ============================================================

export interface HybridRetrieveArgs {
  db: SupabaseClient;
  accountId: string;
  config: Pick<AiConfig, 'embeddingsApiKey'>;
  queryText: string;
  history?: ChatMessage[];
  topK?: number;
}

export interface HybridRetrieveOutput {
  classification: QueryClassification;
  results: RerankResult[];
  retrievalTimeMs: number;
}

export async function executeHybridRetrieval(
  args: HybridRetrieveArgs
): Promise<HybridRetrieveOutput> {
  const startTime = Date.now();
  const { db, accountId, config, queryText, history = [], topK = 6 } = args;

  const processor = new QueryProcessor();
  const classification = processor.classifyAndRewrite(queryText, history);

  // If intent is strictly general technical question and not a follow-up, we can early out or perform light search
  const vectorStore = new VectorStore(db);
  const reranker = new Reranker({ topK });

  let queryEmbedding: number[] | null = null;
  if (config.embeddingsApiKey) {
    try {
      const embedService = new EmbeddingService(config.embeddingsApiKey);
      queryEmbedding = await embedService.embedQuery(
        classification.rewrittenQuery
      );
    } catch (err) {
      console.warn(
        '[HybridRetriever] Embedding generation failed, using lexical FTS fallback:',
        err
      );
    }
  }

  const rawCandidates = await vectorStore.hybridSearch({
    accountId,
    queryText: classification.rewrittenQuery,
    queryEmbedding,
    topK: topK * 3,
  });

  const rerankedResults = reranker.rerank(
    classification.rewrittenQuery,
    rawCandidates
  );

  const retrievalTimeMs = Date.now() - startTime;

  return {
    classification,
    results: rerankedResults,
    retrievalTimeMs,
  };
}
