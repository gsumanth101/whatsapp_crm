import { describe, it, expect } from 'vitest';
import { QueryProcessor } from './query-processor';

describe('QueryProcessor Intent & Rewriting', () => {
  const processor = new QueryProcessor();

  it('classifies organizational policy questions as KNOWLEDGE_BASE', () => {
    const res = processor.classifyAndRewrite('What is our refund policy?');
    expect(res.intent).toBe('KNOWLEDGE_BASE');
    expect(res.confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('classifies general technical questions as GENERAL', () => {
    const res = processor.classifyAndRewrite('What is the difference between REST and GraphQL?');
    expect(res.intent).toBe('GENERAL');
  });

  it('detects conversational follow-ups and rewrites query using context', () => {
    const history = [
      { role: 'user' as const, content: 'What is our leave policy?' },
      { role: 'assistant' as const, content: 'Employees get 20 days annual leave.' },
    ];

    const res = processor.classifyAndRewrite('What about interns?', history);
    expect(res.isFollowUp).toBe(true);
    expect(res.intent).toBe('CONVERSATIONAL');
    expect(res.rewrittenQuery).toContain('Context:');
  });
});
