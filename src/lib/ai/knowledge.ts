import type { SupabaseClient } from '@supabase/supabase-js';
import type { AiConfig } from './types';
import { chunkText } from './chunk';
import { embedTexts, toVectorLiteral } from './embeddings';

// ============================================================
// Knowledge base: ingest & hybrid retrieve
// Supports both Advanced RAG engine and legacy RPC match calls.
// ============================================================

interface MatchRow {
  id: string;
  content: string;
}

const QUERY_STOPWORDS = new Set([
  'a',
  'about',
  'an',
  'and',
  'are',
  'as',
  'at',
  'can',
  'could',
  'do',
  'does',
  'for',
  'from',
  'give',
  'hi',
  'i',
  'in',
  'is',
  'it',
  'me',
  'of',
  'on',
  'please',
  'tell',
  'that',
  'the',
  'this',
  'to',
  'what',
  'whats',
  'who',
  'with',
  'you',
  'your',
]);

export function knowledgeSearchQueries(query: string): string[] {
  const clean = query.toLowerCase().replace(/[^\p{L}\p{N}_@.+-]+/gu, ' ');
  const tokens = clean
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !QUERY_STOPWORDS.has(t));
  const variants = [query.trim()];
  if (tokens.length > 0) variants.push(tokens.slice(0, 8).join(' '));
  for (const token of tokens.slice(0, 4)) variants.push(token);
  return Array.from(new Set(variants.filter(Boolean)));
}

/**
 * (Re)build the chunks for one document.
 */
export async function ingestDocument(
  db: SupabaseClient,
  accountId: string,
  config: Pick<AiConfig, 'embeddingsApiKey'>,
  documentId: string,
  content: string
): Promise<void> {
  const chunks = chunkText(content);

  const { error: delErr } = await db
    .from('ai_knowledge_chunks')
    .delete()
    .eq('document_id', documentId);
  if (delErr) throw delErr;

  if (chunks.length === 0) return;

  let embeddings: number[][] | null = null;
  let embedError: unknown = null;

  if (config.embeddingsApiKey) {
    try {
      embeddings = await embedTexts(config.embeddingsApiKey, chunks);
    } catch (err) {
      embedError = err;
    }
  }

  const rows = chunks.map((chunkContent, i) => ({
    document_id: documentId,
    account_id: accountId,
    chunk_index: i,
    content: chunkContent,
    embedding: embeddings ? toVectorLiteral(embeddings[i]) : null,
  }));

  const { error: insErr } = await db.from('ai_knowledge_chunks').insert(rows);

  try {
    await db
      .from('ai_knowledge_documents')
      .update({
        status: embedError ? 'FAILED' : 'INDEXED',
        last_indexed_at: new Date().toISOString(),
      })
      .eq('id', documentId)
      .eq('account_id', accountId);
  } catch {
    // Ignore if document table is mock or missing status column
  }

  if (insErr) throw insErr;
  if (embedError) throw embedError;
}

/**
 * Retrieve up to `k` knowledge excerpts relevant to `queryText`.
 */
export async function retrieveKnowledge(
  db: SupabaseClient,
  accountId: string,
  config: Pick<AiConfig, 'embeddingsApiKey'>,
  queryText: string,
  k = 5
): Promise<string[]> {
  const query = queryText.trim();
  if (!query || k <= 0) return [];

  try {
    const { count, error } = await db
      .from('ai_knowledge_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId);
    if (error || !count) return [];
  } catch {
    return [];
  }

  const picked = new Map<string, string>();

  // 1. Semantic path
  if (config.embeddingsApiKey) {
    try {
      const [queryEmbedding] = await embedTexts(config.embeddingsApiKey, [
        query,
      ]);
      if (queryEmbedding) {
        const { data, error } = await db.rpc('match_ai_knowledge_semantic', {
          p_account_id: accountId,
          p_query_embedding: toVectorLiteral(queryEmbedding),
          p_match_count: k,
        });
        if (!error && Array.isArray(data)) {
          for (const row of data as MatchRow[]) picked.set(row.id, row.content);
        }
      }
    } catch (err) {
      console.error(
        '[ai knowledge] semantic retrieval failed, falling back to FTS:',
        err
      );
    }
  }

  // 2. Lexical top-up (only executed when semantic hits < k)
  if (picked.size < k) {
    for (const searchQuery of knowledgeSearchQueries(query)) {
      try {
        const { data, error } = await db.rpc('match_ai_knowledge_fts', {
          p_account_id: accountId,
          p_query: searchQuery,
          p_match_count: k,
        });
        if (!error && Array.isArray(data)) {
          for (const row of data as MatchRow[]) {
            if (picked.size >= k) break;
            if (!picked.has(row.id)) picked.set(row.id, row.content);
          }
        }
      } catch (err) {
        console.error('[ai knowledge] lexical retrieval failed:', err);
      }
      if (picked.size >= k) break;
    }
  }

  return Array.from(picked.values()).slice(0, k);
}
