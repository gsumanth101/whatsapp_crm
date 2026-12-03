import { describe, expect, it } from 'vitest';
import { formatWhatsAppMarkdown } from './format';

describe('formatWhatsAppMarkdown', () => {
  it('converts markdown double asterisks **bold** to WhatsApp single asterisk *bold*', () => {
    const input =
      'You can contact us at *+91 7676906172* or **info@sparknodepvtltd.com**.';
    const expected =
      'You can contact us at *+91 7676906172* or *info@sparknodepvtltd.com*.';
    expect(formatWhatsAppMarkdown(input)).toBe(expected);
  });

  it('converts triple asterisks ***bold*** to single asterisk *bold*', () => {
    const input = 'Call ***+91 7676906172*** for details.';
    const expected = 'Call *+91 7676906172* for details.';
    expect(formatWhatsAppMarkdown(input)).toBe(expected);
  });

  it('fixes mismatched asterisks **text* and *text**', () => {
    expect(formatWhatsAppMarkdown('**email*')).toBe('*email*');
    expect(formatWhatsAppMarkdown('*email**')).toBe('*email*');
  });

  it('preserves clean WhatsApp single asterisks *text*', () => {
    const input = 'Please schedule a *free 30-minute consultation*.';
    expect(formatWhatsAppMarkdown(input)).toBe(input);
  });
});
