import type { ChatMessage } from '@/lib/ai/types';
import type { QueryClassification, QueryIntent } from './types';

// ============================================================
// Query Processor: Intent Classification & Query Rewriting
// Supports topic switching and prevents session memory lock-in
// ============================================================

const KB_KEYWORDS = [
  'policy',
  'refund',
  'return',
  'price',
  'pricing',
  'cost',
  'fee',
  'feature',
  'account',
  'hours',
  'location',
  'shipping',
  'delivery',
  'support',
  'contact',
  'terms',
  'condition',
  'document',
  'manual',
  'guide',
  'setup',
  'config',
  'wacrm',
  'whatsapp',
  'crm',
  'service',
  'plan',
  'subscription',
];

const FOLLOWUP_INDICATORS = [
  'that',
  'this',
  'above',
  'previous',
  'interns',
  'what about',
  'how about',
  'tell me more',
  'explain that',
];

export class QueryProcessor {
  /**
   * Classify user query into KNOWLEDGE_BASE, GENERAL, or CONVERSATIONAL,
   * and rewrite the retrieval query cleanly.
   * Prevents session memory pollution when customers switch topics.
   */
  public classifyAndRewrite(
    queryText: string,
    history: ChatMessage[] = []
  ): QueryClassification {
    const rawQuery = queryText.trim();
    const lower = rawQuery.toLowerCase();

    // Detect if this is an explicit follow-up reference to previous context
    const hasFollowUpPronoun = FOLLOWUP_INDICATORS.some((ind) =>
      lower.includes(ind)
    );
    const isShortEllipsis =
      rawQuery.length < 15 &&
      (lower.startsWith('and ') ||
        lower.startsWith('what about') ||
        lower.startsWith('how about') ||
        lower === 'yes' ||
        lower === 'no' ||
        lower === 'more');

    const isFollowUp =
      history.length > 0 && (hasFollowUpPronoun || isShortEllipsis);

    let rewrittenQuery = rawQuery;

    if (isFollowUp) {
      const lastTurns = history.slice(-2);
      const prevContext = lastTurns
        .map((m) => m.content)
        .join(' ')
        .slice(-200);
      rewrittenQuery = `${rawQuery} (Context: ${prevContext})`;
    }

    // Classify intent
    let intent: QueryIntent = 'KNOWLEDGE_BASE';
    let confidence = 0.85;

    const containsKbKeyword = KB_KEYWORDS.some((kw) => lower.includes(kw));

    if (isFollowUp && history.length > 0) {
      intent = 'CONVERSATIONAL';
      confidence = 0.9;
    } else if (
      containsKbKeyword ||
      lower.includes('our') ||
      lower.includes('my')
    ) {
      intent = 'KNOWLEDGE_BASE';
      confidence = 0.95;
    } else if (
      lower.startsWith('what is the difference between') ||
      lower.startsWith('how to write') ||
      lower.startsWith('explain how')
    ) {
      intent = 'GENERAL';
      confidence = 0.9;
    } else {
      intent = 'KNOWLEDGE_BASE';
      confidence = 0.8;
    }

    return {
      intent,
      rewrittenQuery,
      confidence,
      isFollowUp,
    };
  }

  /** Extract key search terms for lexical FTS query variants. */
  public extractSearchTerms(query: string): string[] {
    const clean = query.toLowerCase().replace(/[^\p{L}\p{N}_@.+-]+/gu, ' ');
    const tokens = clean
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);
    const set = new Set<string>();
    set.add(query.trim());
    if (tokens.length > 0) set.add(tokens.slice(0, 6).join(' '));
    for (const t of tokens.slice(0, 4)) set.add(t);
    return Array.from(set);
  }
}
