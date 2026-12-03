import { NextResponse } from 'next/server';
import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { VectorStore } from '@/lib/rag/vector-store';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/knowledge/sources/[id]
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await getCurrentAccount();
    const { data: doc, error } = await supabase
      .from('ai_knowledge_documents')
      .select('*')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error || !doc) {
      return NextResponse.json({ error: 'Source not found' }, { status: 404 });
    }

    return NextResponse.json({ source: doc });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * DELETE /api/knowledge/sources/[id]
 */
export async function DELETE(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('admin');

    const vectorStore = new VectorStore(supabase);
    await vectorStore.deleteSourceChunks(id, accountId);

    const { error } = await supabase
      .from('ai_knowledge_documents')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId);

    if (error) {
      console.error('[knowledge/sources DELETE] error:', error);
      return NextResponse.json(
        { error: 'Failed to delete knowledge source' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
