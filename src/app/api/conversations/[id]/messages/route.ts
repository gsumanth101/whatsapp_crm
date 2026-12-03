import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentAccount } from '@/lib/auth/account';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * DELETE /api/conversations/[id]/messages
 * Clears all messages in a conversation thread without deleting the contact.
 */
export async function DELETE(_request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const { accountId } = await getCurrentAccount();

    const supabase = await createClient();

    // Verify conversation belongs to account
    const { data: conv, error: fetchErr } = await supabase
      .from('conversations')
      .select('id')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (fetchErr || !conv) {
      return NextResponse.json(
        { error: 'Conversation not found' },
        { status: 404 }
      );
    }

    // Delete all messages in the conversation
    const { error: deleteErr } = await supabase
      .from('messages')
      .delete()
      .eq('conversation_id', id);

    if (deleteErr) {
      return NextResponse.json(
        { error: deleteErr.message },
        { status: 500 }
      );
    }

    // Reset conversation metadata (unread_count, last_message)
    await supabase
      .from('conversations')
      .update({
        unread_count: 0,
      })
      .eq('id', id);

    return NextResponse.json({ success: true, message: 'Chat cleared successfully' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
