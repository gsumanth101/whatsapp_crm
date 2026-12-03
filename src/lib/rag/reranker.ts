import type { RerankResult, RetrievalResult } from './types';

// ============================================================
// Candidate Reranker & Confidence Thresholding
// ============================================================

export interface RerankerOptions {
  enabled?: boolean;
  minSimilarityScore?: number;
  topK?: number;
}

export const DEFAULT_SIMILARITY_THRESHOLD = parseFloat(
  process.env.RAG_SIMILARITY_THRESHOLD || '0.015'
);
export const DEFAULT_TOP_K = parseInt(process.env.RAG_TOP_K || '6', 10);

export class Reranker {
  private minScore: number;
  private topK: number;

  constructor(options: RerankerOptions = {}) {
    this.minScore = options.minSimilarityScore ?? DEFAULT_SIMILARITY_THRESHOLD;
    this.topK = options.topK ?? DEFAULT_TOP_K;
  }

  /**
   * Rerank and filter candidate results using term frequency weighting and thresholding.
   */
  public rerank(
    queryText: string,
    candidates: RetrievalResult[]
  ): RerankResult[] {
    if (candidates.length === 0) return [];

    const terms = queryText
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2);

    const reranked: RerankResult[] = candidates.map((cand) => {
      let termBonus = 0;
      const lowerContent = cand.content.toLowerCase();

      for (const term of terms) {
        if (lowerContent.includes(term)) {
          termBonus += 0.05;
        }
      }

      // Combine base retrieval RRF score with keyword match boost
      const rerankScore = Math.min(1.0, cand.score + termBonus);

      return {
        ...cand,
        rerankScore,
      };
    });

    // Sort descending by rerankScore
    reranked.sort((a, b) => b.rerankScore - a.rerankScore);

    // Filter out weak candidates below threshold
    const filtered = reranked.filter((r) => r.rerankScore >= this.minScore);

    return filtered.slice(0, this.topK);
  }
}
