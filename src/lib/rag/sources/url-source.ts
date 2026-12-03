import { KnowledgeSourceHandler, type ParsedSourceContent } from './base';
import { importWebsiteKnowledge } from '@/lib/ai/website-import';

export class UrlSourceHandler extends KnowledgeSourceHandler {
  readonly type = 'url' as const;

  public async parse(input: unknown): Promise<ParsedSourceContent> {
    const rawUrl = typeof input === 'string' ? input : (input as { url: string })?.url;
    if (!rawUrl || typeof rawUrl !== 'string') {
      throw new Error('URL string is required for UrlSourceHandler');
    }

    const imported = await importWebsiteKnowledge(rawUrl.trim());

    return {
      title: imported.title,
      content: imported.content,
      sourceUrl: imported.finalUrl,
      metadata: {
        sourceUrl: imported.finalUrl,
        originalInputUrl: rawUrl,
      },
    };
  }
}
