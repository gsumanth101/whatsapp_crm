import type { ChunkMetadata, DocumentChunk } from './types';

// ============================================================
// Structure-Aware Semantic Chunker
//
// Respects headings, page markers, section headers, paragraphs, and lists.
// Attaches source metadata (title, page, section) to each chunk.
// ============================================================

export interface ChunkingOptions {
  maxChars?: number;
  overlapChars?: number;
  sourceId: string;
  accountId: string;
  documentTitle: string;
  sourceUrl?: string | null;
  mimeType?: string | null;
}

const DEFAULT_MAX_CHARS = 1200;
const DEFAULT_OVERLAP_CHARS = 150;

/** Estimate token count based on string length (~4 chars per token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Split text into semantic chunks while maintaining heading and page metadata.
 */
export function chunkDocument(
  content: string,
  options: ChunkingOptions
): DocumentChunk[] {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS;
  const text = content.replace(/\r\n/g, '\n').trim();

  if (!text) return [];

  // Parse lines to detect page markers or Markdown headers
  const lines = text.split('\n');
  const sections: { page?: number; sectionName?: string; lines: string[] }[] =
    [];

  let currentPage: number | undefined = undefined;
  let currentSection = options.documentTitle;
  let currentLines: string[] = [];

  const pushSection = () => {
    if (currentLines.length > 0) {
      sections.push({
        page: currentPage,
        sectionName: currentSection,
        lines: [...currentLines],
      });
      currentLines = [];
    }
  };

  for (const line of lines) {
    const pageMatch = line.match(/^--- (?:Page|PAGE) (\d+) ---$/i);
    if (pageMatch) {
      pushSection();
      currentPage = parseInt(pageMatch[1], 10);
      continue;
    }

    const headerMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headerMatch) {
      pushSection();
      currentSection = headerMatch[2].trim();
      currentLines.push(line);
      continue;
    }

    currentLines.push(line);
  }
  pushSection();

  // If no structure markers were found, treat the whole document as one section
  if (sections.length === 0) {
    sections.push({
      page: undefined,
      sectionName: options.documentTitle,
      lines: [text],
    });
  }

  const rawChunks: {
    content: string;
    section?: string;
    page?: number;
  }[] = [];

  for (const sec of sections) {
    const sectionText = sec.lines.join('\n').trim();
    if (!sectionText) continue;

    const paragraphs = sectionText
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    let currentBuffer = '';

    const flushBuffer = () => {
      const trimmed = currentBuffer.trim();
      if (trimmed) {
        rawChunks.push({
          content: trimmed,
          section: sec.sectionName,
          page: sec.page,
        });
      }
      currentBuffer = '';
    };

    for (const para of paragraphs) {
      if (para.length > maxChars) {
        flushBuffer();
        // Hard-split oversized paragraph with overlap
        let start = 0;
        while (start < para.length) {
          const slice = para.slice(start, start + maxChars).trim();
          if (slice) {
            rawChunks.push({
              content: slice,
              section: sec.sectionName,
              page: sec.page,
            });
          }
          start += maxChars - overlapChars;
        }
        continue;
      }

      if (
        currentBuffer &&
        currentBuffer.length + 2 + para.length > maxChars
      ) {
        flushBuffer();
        // Add overlap from previous buffer if possible
        if (overlapChars > 0 && currentBuffer.length > overlapChars) {
          const prevOverlap = currentBuffer
            .slice(-overlapChars)
            .split(/\s+/)
            .slice(1)
            .join(' ');
          if (prevOverlap) {
            currentBuffer = `${prevOverlap}\n\n${para}`;
            continue;
          }
        }
      }

      currentBuffer = currentBuffer ? `${currentBuffer}\n\n${para}` : para;
    }
    flushBuffer();
  }

  // Map to DocumentChunk objects
  return rawChunks.map((chunk, index) => {
    const metadata: ChunkMetadata = {
      sourceId: options.sourceId,
      documentTitle: options.documentTitle,
      section: chunk.section ?? options.documentTitle,
      pageNumber: chunk.page ?? null,
      chunkIndex: index,
      tokenCount: estimateTokens(chunk.content),
      sourceUrl: options.sourceUrl ?? null,
      mimeType: options.mimeType ?? null,
    };

    return {
      sourceId: options.sourceId,
      accountId: options.accountId,
      content: chunk.content,
      chunkIndex: index,
      tokenCount: metadata.tokenCount,
      pageNumber: chunk.page ?? null,
      section: chunk.section ?? options.documentTitle,
      metadata,
    };
  });
}
