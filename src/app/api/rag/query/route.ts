import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { loadAiConfig } from '@/lib/ai/config';
import { generateStructuredRAGResponse } from '@/lib/rag/response-generator';
import { AiError } from '@/lib/ai/types';

/**
 * POST /api/rag/query
 *
 * Body: { query, history? }
 * Returns structured RAG answer with citation references and confidence metadata.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');

    const limit = checkRateLimit(`rag-query:${userId}`, RATE_LIMITS.aiDraft);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json().catch(() => null);
    const query = typeof body?.query === 'string' ? body.query.trim() : '';

    if (!query) {
      return NextResponse.json(
        { error: 'query parameter is required' },
        { status: 400 }
      );
    }

    const config = await loadAiConfig(supabase, accountId);
    if (!config) {
      return NextResponse.json(
        {
          error:
            'AI assistant is not configured. Enable it in Settings → AI Assistant.',
          code: 'ai_not_configured',
        },
        { status: 400 }
      );
    }

    const messages = Array.isArray(body?.history) ? body.history : [];

    const ragResponse = await generateStructuredRAGResponse({
      db: supabase,
      accountId,
      config,
      queryText: query,
      messages,
      mode: 'chat',
    });

    return NextResponse.json(ragResponse);
  } catch (err) {
    if (err instanceof AiError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return toErrorResponse(err);
  }
}
