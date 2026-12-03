// ============================================================
// WhatsApp Markdown Formatting Sanitizer
// Converts standard Markdown syntax (e.g. **bold**) to WhatsApp
// native single-character formatting (*bold*).
// ============================================================

export function formatWhatsAppMarkdown(text: string): string {
  if (!text || typeof text !== 'string') return text;

  let out = text;

  // Convert ***triple asterisks*** to single *bold*
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '*$1*');

  // Convert **double asterisks** to single *bold*
  out = out.replace(/\*\*([^*]+)\*\*/g, '*$1*');

  // Fix mismatched **text* or *text** to *text*
  out = out.replace(/\*\*([^*]+)\*/g, '*$1*');
  out = out.replace(/\*([^*]+)\*\*/g, '*$1*');

  return out;
}
