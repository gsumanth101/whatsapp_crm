import type { SupabaseClient } from '@supabase/supabase-js';
import type { AiConfig } from '@/lib/ai/types';
import type { IngestionResult, SourceType } from './types';
import { FileSourceHandler } from './sources/file-source';
import { UrlSourceHandler } from './sources/url-source';
import { TextSourceHandler } from './sources/text-source';
import { chunkDocument } from './chunker';
import { EmbeddingService } from './embedding-service';
import { VectorStore } from './vector-store';
import { AiError } from '@/lib/ai/types';

// ============================================================
// Ingestion Pipeline Coordinator
// ============================================================

export interface IngestSourceArgs {
  db: SupabaseClient;
  accountId: string;
  userId?: string | null;
  config: Pick<AiConfig, 'embeddingsApiKey'>;
  type: SourceType;
  inputPayload: unknown;
  sourceId?: string; // If updating existing document
}

export async function processIngestionJob(
  args: IngestSourceArgs
): Promise<IngestionResult> {
  const { db, accountId, userId, config, type, inputPayload, sourceId } = args;

  // 1. Select source handler
  let handler;
  if (type === 'file') handler = new FileSourceHandler();
  else if (type === 'url') handler = new UrlSourceHandler();
  else handler = new TextSourceHandler();

  // 2. Parse input content
  const parsed = await handler.parse(inputPayload);
  const contentHash = EmbeddingService.hashContent(parsed.content);

  // 3. Create or update document record in DB
  let docId = sourceId;
  if (!docId) {
    let { data: newDoc, error: createErr } = await db
      .from('ai_knowledge_documents')
      .insert({
        account_id: accountId,
        created_by: userId || null,
        type,
        title: parsed.title,
        description: parsed.description || null,
        source_url: parsed.sourceUrl || null,
        file_name: parsed.fileName || null,
        mime_type: parsed.mimeType || null,
        file_size: parsed.fileSize || null,
        status: 'PROCESSING',
        metadata: parsed.metadata || {},
        content_hash: contentHash,
        content: parsed.content,
      })
      .select('id')
      .single();

    if (createErr && (createErr.code === '42703' || createErr.code === 'PGRST204')) {
      const fallback = await db
        .from('ai_knowledge_documents')
        .insert({
          account_id: accountId,
          created_by: userId || null,
          title: parsed.title,
          content: parsed.content,
        })
        .select('id')
        .single();

      newDoc = fallback.data;
      createErr = fallback.error;
    }

    if (createErr || !newDoc) {
      console.error('[IngestionQueue] Insert document failed:', createErr);
      throw new AiError('Failed to create knowledge document record', {
        code: 'db_insert_failed',
        status: 500,
      });
    }
    docId = newDoc.id;
  } else {
    try {
      await db
        .from('ai_knowledge_documents')
        .update({
          status: 'PROCESSING',
          title: parsed.title,
          content: parsed.content,
          content_hash: contentHash,
          updated_at: new Date().toISOString(),
        })
        .eq('id', docId)
        .eq('account_id', accountId);
    } catch {
      await db
        .from('ai_knowledge_documents')
        .update({
          title: parsed.title,
          content: parsed.content,
          updated_at: new Date().toISOString(),
        })
        .eq('id', docId)
        .eq('account_id', accountId);
    }
  }

  if (!docId) {
    throw new AiError('Could not determine document ID for ingestion', {
      code: 'missing_document_id',
      status: 500,
    });
  }

  const documentId: string = docId;
  const vectorStore = new VectorStore(db);

  try {
    // 4. Delete previous chunks if updating
    await vectorStore.deleteSourceChunks(documentId, accountId);

    // 5. Structure-aware semantic chunking
    const chunks = chunkDocument(parsed.content, {
      sourceId: documentId,
      accountId,
      documentTitle: parsed.title,
      sourceUrl: parsed.sourceUrl,
      mimeType: parsed.mimeType,
    });

    if (chunks.length === 0) {
      await db
        .from('ai_knowledge_documents')
        .update({ status: 'INDEXED', last_indexed_at: new Date().toISOString() })
        .eq('id', documentId);

      return {
        sourceId: documentId,
        chunksCount: 0,
        status: 'INDEXED',
      };
    }

    // 6. Embed chunks if key exists
    let embeddings: number[][] | null = null;
    let embedWarning: string | undefined;

    if (config.embeddingsApiKey) {
      try {
        const embedService = new EmbeddingService(config.embeddingsApiKey);
        const textsToEmbed = chunks.map((c) => c.content);
        embeddings = await embedService.embedBatch(textsToEmbed);

        // Attach embeddings to chunks
        chunks.forEach((c, idx) => {
          c.embedding = embeddings ? embeddings[idx] : null;
        });
      } catch (embedErr) {
        const msg =
          embedErr instanceof Error ? embedErr.message : String(embedErr);
        console.warn('[IngestionQueue] Embeddings failed, using lexical FTS:', msg);
        embedWarning = `Semantic indexing failed (${msg}). Saved with keyword FTS search.`;
      }
    }

    // 7. Store chunks into vector store
    await vectorStore.insertChunks(chunks, accountId);

    // 8. Update status to INDEXED
    try {
      await db
        .from('ai_knowledge_documents')
        .update({
          status: 'INDEXED',
          last_indexed_at: new Date().toISOString(),
        })
        .eq('id', documentId);
    } catch {
      // Ignore if columns missing on legacy schema
    }

    return {
      sourceId: documentId,
      chunksCount: chunks.length,
      status: 'INDEXED',
      warning: embedWarning,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[IngestionQueue] Ingestion job failed:', err);

    try {
      await db
        .from('ai_knowledge_documents')
        .update({ status: 'FAILED' })
        .eq('id', documentId);
    } catch {
      // Ignore if column missing
    }

    throw new AiError(`Document ingestion failed: ${errorMsg}`, {
      code: 'ingestion_failed',
      status: 500,
    });
  }
}
