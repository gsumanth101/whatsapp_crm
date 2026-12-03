import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCurrentAccount } from '@/lib/auth/account';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * DELETE /api/contacts/[id]
 * Permanently deletes a contact and their associated conversations/messages.
 */
export async function DELETE(_request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const { accountId } = await getCurrentAccount();

    const supabase = await createClient();

    // Verify contact belongs to account
    const { data: contact, error: fetchErr } = await supabase
      .from('contacts')
      .select('id')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (fetchErr || !contact) {
      return NextResponse.json(
        { error: 'Contact not found' },
        { status: 404 }
      );
    }

    // Delete conversations (messages cascade via foreign key / manual clean)
    const { data: convs } = await supabase
      .from('conversations')
      .select('id')
      .eq('contact_id', id)
      .eq('account_id', accountId);

    if (convs && convs.length > 0) {
      const convIds = convs.map((c) => c.id);
      await supabase.from('messages').delete().in('conversation_id', convIds);
      await supabase.from('conversations').delete().in('id', convIds);
    }

    // Delete contact tags
    await supabase.from('contact_tags').delete().eq('contact_id', id);

    // Delete contact
    const { error: deleteErr } = await supabase
      .from('contacts')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId);

    if (deleteErr) {
      return NextResponse.json(
        { error: deleteErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, message: 'Contact deleted' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
