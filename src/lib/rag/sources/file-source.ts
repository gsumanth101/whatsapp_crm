import { KnowledgeSourceHandler, type ParsedSourceContent } from './base';
import { AiError } from '@/lib/ai/types';

export interface FileInput {
  fileName: string;
  mimeType: string;
  buffer: Buffer | string;
  size?: number;
}

export class FileSourceHandler extends KnowledgeSourceHandler {
  readonly type = 'file' as const;

  public async parse(input: unknown): Promise<ParsedSourceContent> {
    const file = input as FileInput;
    if (!file || !file.fileName) {
      throw new AiError('Invalid file upload payload.', {
        code: 'invalid_file',
        status: 400,
      });
    }

    const { fileName, mimeType, buffer, size } = file;
    const contentString =
      typeof buffer === 'string'
        ? buffer
        : buffer.toString('utf-8');

    let parsedText = '';
    const metadata: Record<string, unknown> = {
      fileName,
      mimeType,
      fileSize: size || contentString.length,
    };

    const ext = fileName.split('.').pop()?.toLowerCase() || '';

    if (ext === 'json' || mimeType.includes('json')) {
      parsedText = this.parseJson(contentString);
    } else if (ext === 'csv' || mimeType.includes('csv')) {
      parsedText = this.parseCsv(contentString);
    } else if (ext === 'md' || ext === 'markdown') {
      parsedText = contentString;
    } else if (ext === 'txt' || mimeType.includes('text/plain')) {
      parsedText = contentString;
    } else if (ext === 'pdf') {
      parsedText = this.parsePdf(buffer);
    } else if (ext === 'docx') {
      parsedText = this.parseDocx(buffer);
    } else if (ext === 'xlsx' || ext === 'xls') {
      parsedText = this.parseSpreadsheet(contentString);
    } else {
      // Fallback: treat as raw text if printable
      parsedText = contentString;
    }

    if (!parsedText || parsedText.trim().length < 10) {
      throw new AiError(
        `File ${fileName} could not be read or contains insufficient text.`,
        { code: 'empty_file', status: 400 }
      );
    }

    const title = fileName.replace(/\.[^/.]+$/, '');

    return {
      title,
      content: parsedText.trim(),
      fileName,
      mimeType,
      fileSize: size || contentString.length,
      metadata,
    };
  }

  private parseJson(raw: string): string {
    try {
      const obj = JSON.parse(raw);
      return JSON.stringify(obj, null, 2);
    } catch {
      return raw;
    }
  }

  private parseCsv(raw: string): string {
    const lines = raw.split(/\r?\n/).filter(Boolean);
    if (lines.length === 0) return '';
    const headers = lines[0].split(',').map((h) => h.trim());
    const formatted: string[] = [`Headers: ${headers.join(' | ')}`];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      formatted.push(`Row ${i}: ${cols.join(' | ')}`);
    }
    return formatted.join('\n');
  }

  private parsePdf(buffer: Buffer | string): string {
    // Robust extract text from PDF buffer/string with page demarcations
    const str = typeof buffer === 'string' ? buffer : buffer.toString('binary');
    const textMatches: string[] = [];
    
    // Look for text streams in PDF object definitions
    const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]+endstream/g;
    let match: RegExpExecArray | null;
    let pageNum = 1;

    while ((match = streamRegex.exec(str)) !== null) {
      const streamData = match[1];
      // Extract printable characters between parentheses (PDF TJ/Tj operators)
      const tjMatches = streamData.match(/\(([^()]*)\)\s*(?:Tj|TJ|\')/g);
      if (tjMatches && tjMatches.length > 0) {
        const pageText = tjMatches
          .map((m) => m.replace(/[\(\)\\\']/g, ' ').trim())
          .filter((t) => t.length > 1)
          .join(' ');
        if (pageText.trim()) {
          textMatches.push(`--- Page ${pageNum} ---\n${pageText}`);
          pageNum++;
        }
      }
    }

    if (textMatches.length > 0) {
      return textMatches.join('\n\n');
    }

    // Fallback: clean non-printable characters from binary
    const cleaned = str
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ')
      .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ')
      .replace(/\s+/g, ' ');
    return cleaned.slice(0, 50000);
  }

  private parseDocx(buffer: Buffer | string): string {
    const str = typeof buffer === 'string' ? buffer : buffer.toString('binary');
    // Extract text paragraphs inside docx word/document.xml tags
    const matches = str.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi);
    if (matches) {
      return matches
        .map((m) => m.replace(/<[^>]+>/g, '').trim())
        .filter(Boolean)
        .join(' ');
    }
    return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  }

  private parseSpreadsheet(content: string): string {
    return content.replace(/[^\x20-\x7E\n\r\t]/g, ' ').trim();
  }
}
