import { supabaseAdmin } from './admin-client';
import { loadAiConfig } from './config';
import { buildConversationContext } from './context';
import { retrieveKnowledge } from './knowledge';
import { generateReply } from './generate';
import { DEFAULT_HANDOFF_CUSTOMER_REPLY, buildSystemPrompt } from './defaults';
import { buildHandoffSummary } from './handoff';
import { logAiUsage } from './usage';
import { latestUserMessage } from './query';
import { engineSendText } from '@/lib/flows/meta-send';
import { notifyBusinessTeamOnAiBooking } from './notifications';
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit';

interface DispatchArgs {
  /** Tenancy key — drives config, contact, and whatsapp_config lookups. */
  accountId: string;
  conversationId: string;
  contactId: string;
  /** The account's WhatsApp config owner, used for the outbound send's
   *  audit columns (mirrors how the flow runner passes it through). */
  configOwnerUserId: string;
}

/**
 * AI auto-reply for a freshly-arrived inbound message.
 */
export async function dispatchInboundToAiReply(
  args: DispatchArgs
): Promise<void> {
  const { accountId, conversationId, contactId, configOwnerUserId } = args;

  try {
    const db = supabaseAdmin();

    const config = await loadAiConfig(db, accountId);
    if (!config || !config.autoReplyEnabled) return;

    // Check automations
    const { data: autoResponders } = await db
      .from('automations')
      .select('id')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .in('trigger_type', ['new_message_received', 'keyword_match'])
      .limit(1);
    if (autoResponders && autoResponders.length > 0) return;

    const { data: conv, error: convErr } = await db
      .from('conversations')
      .select('assigned_agent_id, ai_autoreply_disabled, ai_reply_count')
      .eq('id', conversationId)
      .maybeSingle();
    if (convErr || !conv) return;
    if (conv.assigned_agent_id) return; // a human owns this thread
    if (conv.ai_autoreply_disabled) return;
    if (conv.ai_reply_count >= config.autoReplyMaxPerConversation) return;

    const messages = await buildConversationContext(db, conversationId);
    if (messages.length === 0) return;

    const acctLimit = checkRateLimit(
      `ai-autoreply:${accountId}`,
      RATE_LIMITS.aiAutoReplyAccount
    );
    if (!acctLimit.success) {
      console.warn(
        `[ai auto-reply] account ${accountId} hit rate limit — skipping.`
      );
      return;
    }

    // Ground the reply in the account's knowledge base (best-effort).
    const knowledge = await retrieveKnowledge(
      db,
      accountId,
      config,
      latestUserMessage(messages)
    );

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
      matchCustomerLanguage: config.matchCustomerLanguage,
    });

    let genResult;
    try {
      genResult = await generateReply({
        config,
        systemPrompt,
        messages,
      });
    } catch (genErr) {
      console.warn('[ai auto-reply] LLM generation error (rate limit or network):', genErr);
      // Fallback to handoff on rate limit or provider error so the customer is not left hanging
      genResult = { text: DEFAULT_HANDOFF_CUSTOMER_REPLY, handoff: true, usage: null };
    }

    const { text, handoff, usage } = genResult;

    void logAiUsage(db, {
      accountId,
      conversationId,
      mode: 'auto_reply',
      provider: config.provider,
      model: config.model,
      usage,
    });

    if (handoff || !text) {
      const summary = buildHandoffSummary({
        messages,
        replyCount: conv.ai_reply_count ?? 0,
      });
      const update: Record<string, unknown> = {
        ai_autoreply_disabled: true,
        ai_handoff_summary: summary,
      };
      if (config.handoffAgentId && !conv.assigned_agent_id) {
        update.assigned_agent_id = config.handoffAgentId;
      }
      await db.from('conversations').update(update).eq('id', conversationId);
      await engineSendText({
        accountId,
        userId: configOwnerUserId,
        conversationId,
        contactId,
        text: text || DEFAULT_HANDOFF_CUSTOMER_REPLY,
        aiGenerated: true,
      });
      return;
    }

    const { data: claimed, error: claimErr } = await db.rpc(
      'claim_ai_reply_slot',
      {
        conversation_id: conversationId,
        max_replies: config.autoReplyMaxPerConversation,
      }
    );
    if (claimErr) {
      console.error('[ai auto-reply] claim_ai_reply_slot failed:', claimErr);
      return;
    }
    if (claimed !== true) return;

    await engineSendText({
      accountId,
      userId: configOwnerUserId,
      conversationId,
      contactId,
      text,
      aiGenerated: true,
    });

    // Check if the AI reply confirms an actual consultation/meeting booking
    // Must be an actual confirmation statement, NOT an open question offering options
    const lowerText = text.toLowerCase();
    const isQuestion = text.includes('?') || lowerText.includes('would you');
    const hasConfirmationPhrase =
      lowerText.includes('i\'ve booked') ||
      lowerText.includes('i have booked') ||
      lowerText.includes('booked a') ||
      lowerText.includes('locked in') ||
      lowerText.includes('booking confirmed') ||
      lowerText.includes('consultation is booked') ||
      lowerText.includes('call is booked') ||
      lowerText.includes('call is scheduled') ||
      lowerText.includes('meeting is confirmed');

    const isBookingConfirmation = !isQuestion && hasConfirmationPhrase;

    if (isBookingConfirmation) {
      const { data: contactRecord } = await db
        .from('contacts')
        .select('name, phone')
        .eq('id', contactId)
        .maybeSingle();

      void notifyBusinessTeamOnAiBooking({
        db,
        accountId,
        conversationId,
        contactId,
        contactPhone: contactRecord?.phone || '',
        contactName: contactRecord?.name || '',
        details: text,
      });
    }
  } catch (err) {
    console.error('[ai auto-reply] dispatch failed:', err);
  }
}
