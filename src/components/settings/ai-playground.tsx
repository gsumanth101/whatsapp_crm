'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Sparkles, Loader2, BookOpen, CheckCircle2, ShieldAlert, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { RagSourcesDisplay } from '@/components/chat/rag-sources-display';
import type { SourceCitation } from '@/lib/rag/types';

interface RagQueryResponse {
  answer: string;
  citations?: SourceCitation[];
  isGrounded?: boolean;
  classification?: {
    intent?: 'KNOWLEDGE_BASE' | 'GENERAL' | 'CONVERSATIONAL';
  };
  error?: string;
}

export function AiPlaygroundCard() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<RagQueryResponse | null>(null);

  const sampleQuestions = [
    'What services do you provide?',
    'What is your pricing?',
    'What is ChatGPT?',
  ];

  const handleTestQuery = async (queryToSubmit?: string) => {
    const q = (queryToSubmit || query).trim();
    if (!q) {
      toast.error('Please enter a question to test.');
      return;
    }

    setLoading(true);
    setResponse(null);

    try {
      const res = await fetch('/api/rag/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to generate test response');
        return;
      }

      setResponse(data);
    } catch {
      toast.error('Error connecting to AI service');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-primary/20 bg-gradient-to-b from-card to-muted/20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Sparkles className="h-5 w-5 text-primary" />
          Test AI Agent (Playground)
        </CardTitle>
        <CardDescription>
          Ask a test question to verify how the AI agent responds and grounds answers in your Knowledge Base before going live with customers.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            placeholder="Ask a sample question (e.g. What services do you provide?)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !loading) {
                void handleTestQuery();
              }
            }}
            disabled={loading}
            className="flex-1"
          />
          <Button onClick={() => void handleTestQuery()} disabled={loading || !query.trim()}>
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Send className="mr-2 h-4 w-4" />
            )}
            Test Response
          </Button>
        </div>

        <div className="flex flex-wrap gap-2 items-center text-xs text-muted-foreground">
          <span>Try quick samples:</span>
          {sampleQuestions.map((sq) => (
            <button
              key={sq}
              type="button"
              onClick={() => {
                setQuery(sq);
                void handleTestQuery(sq);
              }}
              disabled={loading}
              className="rounded-full bg-muted px-2.5 py-1 hover:bg-primary/10 hover:text-primary transition-colors border border-border"
            >
              &quot;{sq}&quot;
            </button>
          ))}
        </div>

        {response && (
          <div className="mt-4 rounded-lg border border-border bg-background p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Simulated AI Agent Response
              </span>
              <div className="flex items-center gap-2">
                {response.isGrounded ? (
                  <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 flex gap-1 items-center">
                    <CheckCircle2 className="h-3 w-3" /> Grounded in Knowledge Base
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 flex gap-1 items-center">
                    <ShieldAlert className="h-3 w-3" /> Out-of-Scope / General
                  </Badge>
                )}
              </div>
            </div>

            <div className="text-sm whitespace-pre-wrap leading-relaxed text-foreground">
              {response.answer}
            </div>

            {response.citations && response.citations.length > 0 && (
              <div className="pt-1">
                <RagSourcesDisplay sources={response.citations} />
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
