import type { SupabaseClient } from '@supabase/supabase-js';
import { dispatchWebhookEvent } from '@/lib/webhooks/deliver';

export interface NotifyBookingArgs {
  db: SupabaseClient;
  accountId: string;
  conversationId: string;
  contactId: string;
  contactPhone: string;
  contactName?: string;
  details: string;
}

/**
 * Notify business team via in-app notifications and outbound webhooks
 * whenever the AI Assistant completes a meeting/consultation booking or handoff.
 */
export async function notifyBusinessTeamOnAiBooking(
  args: NotifyBookingArgs
): Promise<void> {
  const { db, accountId, conversationId, contactId, contactPhone, contactName, details } = args;

  try {
    // 1. Fetch team members in this account to notify in WACRM app
    const { data: members } = await db
      .from('profiles')
      .select('user_id')
      .eq('account_id', accountId);

    const displayName = contactName ? `${contactName} (${contactPhone})` : contactPhone;

    if (members && members.length > 0) {
      const rows = members.map((m) => ({
        account_id: accountId,
        user_id: m.user_id,
        type: 'conversation_assigned',
        conversation_id: conversationId,
        contact_id: contactId,
        title: '📅 AI Consultation Call Booked!',
        body: `AI Assistant confirmed a meeting for ${displayName}: "${details.slice(0, 140)}"`,
      }));

      try {
        await db.from('notifications').insert(rows);
      } catch (err) {
        console.warn('[ai notifications] insert failed:', err);
      }
    }

    // 2. Dispatch outbound webhook event to external systems (Slack, Zapier, Webhook listeners)
    try {
      await dispatchWebhookEvent(db, accountId, 'ai.lead_booked', {
        event: 'ai.lead_booked',
        account_id: accountId,
        conversation_id: conversationId,
        contact_id: contactId,
        contact_phone: contactPhone,
        contact_name: contactName || null,
        booking_details: details,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('[ai webhook] lead_booked dispatch failed:', err);
    }
  } catch (err) {
    console.error('[ai notifications] error informing business team:', err);
  }
}
