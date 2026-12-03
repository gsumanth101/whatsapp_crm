'use client';

import { BookOpen, ExternalLink, FileText, Globe } from 'lucide-react';
import type { SourceCitation } from '@/lib/rag/types';

interface RagSourcesDisplayProps {
  sources: SourceCitation[];
  confidence?: number;
  type?: string;
}

export function RagSourcesDisplay({
  sources,
  confidence,
  type,
}: RagSourcesDisplayProps) {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-3 rounded-lg border border-border/80 bg-muted/40 p-3 text-xs">
      <div className="flex items-center justify-between font-medium text-foreground">
        <div className="flex items-center gap-1.5">
          <BookOpen className="h-3.5 w-3.5 text-primary" />
          <span>Grounded Sources ({sources.length})</span>
        </div>
        {confidence !== undefined && (
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
            {Math.round(confidence * 100)}% Confidence
          </span>
        )}
      </div>

      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {sources.map((src, idx) => {
          const isUrl = Boolean(src.url);
          const Icon = isUrl ? Globe : FileText;

          return (
            <div
              key={`${src.sourceId}-${idx}`}
              className="flex items-start justify-between gap-2 rounded border border-border/60 bg-background/60 p-2 transition-colors hover:bg-background"
            >
              <div className="flex min-w-0 items-start gap-1.5">
                <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">
                    {src.title}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {src.page ? `Page ${src.page}` : ''}
                    {src.page && src.section ? ' • ' : ''}
                    {src.section ? src.section : ''}
                  </p>
                </div>
              </div>

              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-muted-foreground hover:text-primary"
                  title="View Source URL"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
