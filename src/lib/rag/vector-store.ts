import type { SupabaseClient } from '@supabase/supabase-js';
import type { DocumentChunk, RetrievalResult } from './types';
import { toVectorLiteral } from '@/lib/ai/embeddings';

// ============================================================
// Tenant-Isolated Vector Store Abstraction
// ============================================================

export class VectorStore {
  private db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  /**
   * Delete all existing chunks for a document source.
   */
  public async deleteSourceChunks(
    sourceId: string,
    accountId: string
  ): Promise<void> {
    const { error } = await this.db
      .from('ai_knowledge_chunks')
      .delete()
      .eq('document_id', sourceId)
      .eq('account_id', accountId);

    if (error) {
      console.error('[VectorStore] Delete chunks failed:', error);
      throw error;
    }
  }

  /**
   * Insert/upsert document chunks with vector embeddings and rich metadata.
   */
  public async insertChunks(
    chunks: DocumentChunk[],
    accountId: string
  ): Promise<void> {
    if (chunks.length === 0) return;

    const rows = chunks.map((c) => ({
      document_id: c.sourceId,
      account_id: accountId,
      chunk_index: c.chunkIndex,
      content: c.content,
      embedding: c.embedding ? toVectorLiteral(c.embedding) : null,
      token_count: c.tokenCount ?? null,
      page_number: c.pageNumber ?? null,
      section: c.section ?? null,
      metadata: c.metadata ?? {},
    }));

    const { error } = await this.db.from('ai_knowledge_chunks').insert(rows);

    if (error) {
      console.error('[VectorStore] Insert chunks failed:', error);
      throw error;
    }
  }

  /**
   * Hybrid Search RPC call: Combines semantic vector similarity search and keyword FTS using RRF.
   */
  public async hybridSearch(args: {
    accountId: string;
    queryText: string;
    queryEmbedding?: number[] | null;
    topK?: number;
  }): Promise<RetrievalResult[]> {
    const { accountId, queryText, queryEmbedding, topK = 10 } = args;

    const embeddingLiteral = queryEmbedding
      ? toVectorLiteral(queryEmbedding)
      : null;

    try {
      const { data, error } = await this.db.rpc('match_ai_knowledge_hybrid', {
        p_account_id: accountId,
        p_query_text: queryText,
        p_query_embedding: embeddingLiteral,
        p_match_count: topK,
      });

      if (error) {
        console.warn(
          '[VectorStore] Hybrid RPC missing or failed, falling back:',
          error
        );
        return await this.fallbackSearch({
          accountId,
          queryText,
          queryEmbedding,
          topK,
        });
      }

      if (!Array.isArray(data) || data.length === 0) return [];

      // Fetch document titles for citations
      const documentIds = Array.from(
        new Set(data.map((row: { document_id: string }) => row.document_id))
      );
      const docTitles = await this.fetchDocumentTitles(documentIds, accountId);

      return data.map(
        (row: {
          id: string;
          document_id: string;
          content: string;
          page_number?: number | null;
          section?: string | null;
          metadata?: Record<string, unknown>;
          score: number;
        }) => {
          const docInfo = docTitles.get(row.document_id);
          const metadata = (row.metadata as Record<string, unknown>) || {};
          return {
            chunkId: row.id,
            sourceId: row.document_id,
            documentTitle: docInfo?.title || 'Knowledge Source',
            content: row.content,
            pageNumber: row.page_number ?? (metadata.pageNumber as number) ?? null,
            section: row.section ?? (metadata.section as string) ?? null,
            sourceUrl: docInfo?.sourceUrl || (metadata.sourceUrl as string) || null,
            score: row.score,
            metadata: {
              sourceId: row.document_id,
              documentTitle: docInfo?.title || 'Knowledge Source',
              section: row.section ?? (metadata.section as string) ?? null,
              pageNumber: row.page_number ?? (metadata.pageNumber as number) ?? null,
              chunkIndex: (metadata.chunkIndex as number) ?? 0,
              sourceUrl: docInfo?.sourceUrl || (metadata.sourceUrl as string) || null,
            },
          };
        }
      );
    } catch (err) {
      console.error('[VectorStore] Hybrid search exception:', err);
      return [];
    }
  }

  private async fetchDocumentTitles(
    documentIds: string[],
    accountId: string
  ): Promise<Map<string, { title: string; sourceUrl?: string | null }>> {
    const map = new Map<string, { title: string; sourceUrl?: string | null }>();
    if (documentIds.length === 0) return map;

    const { data } = await this.db
      .from('ai_knowledge_documents')
      .select('id, title, source_url')
      .in('id', documentIds)
      .eq('account_id', accountId);

    if (data) {
      for (const doc of data) {
        map.set(doc.id, { title: doc.title, sourceUrl: doc.source_url });
      }
    }
    return map;
  }

  private async fallbackSearch(args: {
    accountId: string;
    queryText: string;
    queryEmbedding?: number[] | null;
    topK: number;
  }): Promise<RetrievalResult[]> {
    const { accountId, queryText, queryEmbedding, topK } = args;
    const results: RetrievalResult[] = [];

    if (queryEmbedding) {
      const { data } = await this.db.rpc('match_ai_knowledge_semantic', {
        p_account_id: accountId,
        p_query_embedding: toVectorLiteral(queryEmbedding),
        p_match_count: topK,
      });
      if (Array.isArray(data)) {
        for (const row of data) {
          results.push({
            chunkId: row.id,
            sourceId: row.document_id || '',
            documentTitle: 'Knowledge Source',
            content: row.content,
            score: 1.0 - (row.distance || 0),
            metadata: {
              sourceId: row.document_id || '',
              documentTitle: 'Knowledge Source',
              chunkIndex: 0,
            },
          });
        }
      }
    }

    if (results.length < topK) {
      const { data } = await this.db.rpc('match_ai_knowledge_fts', {
        p_account_id: accountId,
        p_query: queryText,
        p_match_count: topK - results.length,
      });
      if (Array.isArray(data)) {
        for (const row of data) {
          if (!results.some((r) => r.chunkId === row.id)) {
            results.push({
              chunkId: row.id,
              sourceId: row.document_id || '',
              documentTitle: 'Knowledge Source',
              content: row.content,
              score: row.rank || 0.5,
              metadata: {
                sourceId: row.document_id || '',
                documentTitle: 'Knowledge Source',
                chunkIndex: 0,
              },
            });
          }
        }
      }
    }

    return results;
  }
}
