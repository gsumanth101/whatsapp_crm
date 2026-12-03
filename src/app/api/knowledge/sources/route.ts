import { NextResponse } from 'next/server';
import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { loadEmbeddingsKey } from '@/lib/ai/config';
import { processIngestionJob } from '@/lib/rag/ingestion-queue';
import { AiError } from '@/lib/ai/types';
import type { SourceType } from '@/lib/rag/types';

/**
 * GET /api/knowledge/sources
 *
 * List all knowledge sources for the account with status, metadata, and type.
 * Includes graceful fallback for databases missing migration 043 columns.
 */
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount();
    let { data, error } = await supabase
      .from('ai_knowledge_documents')
      .select(
        'id, title, description, type, status, source_url, file_name, file_size, mime_type, updated_at, last_indexed_at, version'
      )
      .eq('account_id', accountId)
      .order('updated_at', { ascending: false });

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const fallback = await supabase
        .from('ai_knowledge_documents')
        .select('id, title, updated_at')
        .eq('account_id', accountId)
        .order('updated_at', { ascending: false });

      if (!fallback.error && fallback.data) {
        data = fallback.data.map((d) => ({
          ...d,
          type: 'text' as const,
          status: 'INDEXED' as const,
          description: null,
          source_url: null,
          file_name: null,
          file_size: null,
          mime_type: null,
          last_indexed_at: d.updated_at,
          version: 1,
        }));
        error = null;
      }
    }

    if (error) {
      console.error('[knowledge/sources GET] error:', error);
      return NextResponse.json(
        { error: 'Failed to load knowledge sources' },
        { status: 500 }
      );
    }
    return NextResponse.json({ sources: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/knowledge/sources
 *
 * Add a new Knowledge Source (File upload, URL link, or Text entry).
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin');
    const limit = checkRateLimit(`knowledge-add:${userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Invalid JSON payload' },
        { status: 400 }
      );
    }

    const type: SourceType = body.type || (body.url ? 'url' : body.fileName ? 'file' : 'text');
    const { key: embeddingsApiKey, corrupt } = await loadEmbeddingsKey(
      supabase,
      accountId
    );

    let result;
    try {
      result = await processIngestionJob({
        db: supabase,
        accountId,
        userId,
        config: { embeddingsApiKey },
        type,
        inputPayload: body,
      });
    } catch (err) {
      if (err instanceof AiError) {
        return NextResponse.json(
          { error: err.message, code: err.code },
          { status: err.status }
        );
      }
      throw err;
    }

    let warning = result.warning;
    if (corrupt) {
      warning =
        'Saved with keyword FTS search only — your embeddings key could not be decrypted.';
    }

    return NextResponse.json({
      success: true,
      id: result.sourceId,
      status: result.status,
      chunksCount: result.chunksCount,
      warning,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
