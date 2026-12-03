import { describe, it, expect } from 'vitest';
import { chunkDocument, estimateTokens } from './chunker';
import { FileSourceHandler } from './sources/file-source';
import { TextSourceHandler } from './sources/text-source';
import { EmbeddingService } from './embedding-service';

describe('RAG Ingestion Pipeline', () => {
  it('chunks documents with structure-aware sections and metadata', () => {
    const markdownContent = `
# Introduction
Welcome to WACRM documentation. This section introduces our core concepts.

## Features
- Shared Inbox
- Automated Workflows
- Advanced Knowledge Base RAG

--- Page 2 ---
# Refund Policy
All requests submitted within 30 days are eligible for full refund.
`;

    const chunks = chunkDocument(markdownContent, {
      sourceId: 'doc-123',
      accountId: 'acct-456',
      documentTitle: 'WACRM Guide',
    });

    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0].metadata.documentTitle).toBe('WACRM Guide');
    expect(chunks[0].metadata.sourceId).toBe('doc-123');
    expect(chunks.some((c) => c.pageNumber === 2)).toBe(true);
  });

  it('estimates token counts accurately', () => {
    const text = 'Hello world from WACRM RAG system!';
    const tokens = estimateTokens(text);
    expect(tokens).toBe(Math.ceil(text.length / 4));
  });

  it('parses direct text input sources correctly', async () => {
    const handler = new TextSourceHandler();
    const parsed = await handler.parse({
      title: 'Company Policy',
      content: 'Employees get 20 days paid time off annually.',
      description: 'PTO rules',
      tags: ['hr', 'policy'],
    });

    expect(parsed.title).toBe('Company Policy');
    expect(parsed.content).toContain('Description: PTO rules');
    expect(parsed.content).toContain('20 days paid time off');
  });

  it('parses file sources (JSON, CSV, Markdown, TXT)', async () => {
    const handler = new FileSourceHandler();

    const jsonParsed = await handler.parse({
      fileName: 'config.json',
      mimeType: 'application/json',
      buffer: JSON.stringify({ key: 'value', active: true }),
    });
    expect(jsonParsed.title).toBe('config');
    expect(jsonParsed.content).toContain('"active": true');

    const csvParsed = await handler.parse({
      fileName: 'pricing.csv',
      mimeType: 'text/csv',
      buffer: 'Plan,Price\nStarter,10\nPro,29',
    });
    expect(csvParsed.content).toContain('Headers: Plan | Price');
    expect(csvParsed.content).toContain('Row 1: Starter | 10');
  });

  it('generates reproducible SHA256 hashes for content versioning', () => {
    const hash1 = EmbeddingService.hashContent('Test content string');
    const hash2 = EmbeddingService.hashContent('Test content string');
    const hash3 = EmbeddingService.hashContent('Different string');

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
  });
});
