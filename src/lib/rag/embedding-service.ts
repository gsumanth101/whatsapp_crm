import crypto from 'node:crypto';
import { embedTexts } from '@/lib/ai/embeddings';

// ============================================================
// Dedicated Embedding Service
// ============================================================

export const DEFAULT_EMBEDDING_MODEL =
  process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
export const DEFAULT_EMBEDDING_DIMENSIONS = parseInt(
  process.env.EMBEDDING_DIMENSIONS || '1536',
  10
);

export class EmbeddingService {
  private apiKey: string;
  private model: string;

  constructor(
    apiKey: string,
    model: string = DEFAULT_EMBEDDING_MODEL
  ) {
    this.apiKey = apiKey;
    this.model = model;
  }

  /** Calculate SHA-256 hash of document content for versioning and re-index detection. */
  public static hashContent(content: string): string {
    return crypto.createHash('sha256').update(content.trim()).digest('hex');
  }

  /** Embed a single query string. */
  public async embedQuery(queryText: string): Promise<number[]> {
    const vectors = await this.embedBatch([queryText]);
    if (!vectors || vectors.length === 0) {
      throw new Error('Failed to generate embedding for query');
    }
    return vectors[0];
  }

  /** Embed a batch of text chunks, preserving input order. */
  public async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    return await embedTexts(this.apiKey, texts);
  }
}
