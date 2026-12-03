import { KnowledgeSourceHandler, type ParsedSourceContent } from './base';
import { AiError } from '@/lib/ai/types';

export interface TextInput {
  title: string;
  content: string;
  description?: string | null;
  tags?: string[];
  category?: string;
}

export class TextSourceHandler extends KnowledgeSourceHandler {
  readonly type = 'text' as const;

  public async parse(input: unknown): Promise<ParsedSourceContent> {
    const textData = input as TextInput;
    if (!textData || !textData.title?.trim() || !textData.content?.trim()) {
      throw new AiError('Title and content are required for direct text input.', {
        code: 'missing_fields',
        status: 400,
      });
    }

    const { title, content, description, tags, category } = textData;

    let fullContent = content.trim();
    if (description && description.trim()) {
      fullContent = `Description: ${description.trim()}\n\n${fullContent}`;
    }

    return {
      title: title.trim(),
      description: description?.trim() || null,
      content: fullContent,
      metadata: {
        tags: tags || [],
        category: category || null,
      },
    };
  }
}
