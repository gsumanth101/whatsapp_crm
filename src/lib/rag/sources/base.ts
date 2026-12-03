import type { SourceType } from '../types';

export interface ParsedSourceContent {
  title: string;
  description?: string | null;
  content: string;
  sourceUrl?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  metadata?: Record<string, unknown>;
}

export abstract class KnowledgeSourceHandler {
  abstract readonly type: SourceType;

  /**
   * Parse raw input (File buffer/string, URL, or plain text) into structured content.
   */
  abstract parse(input: unknown): Promise<ParsedSourceContent>;
}
