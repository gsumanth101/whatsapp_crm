'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Loader2,
  Plus,
  Trash2,
  Pencil,
  RefreshCw,
  BookOpen,
  Globe,
  Upload,
  FileText,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { useTranslations } from 'next-intl';
import type { IngestionStatus, SourceType } from '@/lib/rag/types';

interface DocSummary {
  id: string;
  title: string;
  type?: SourceType;
  status?: IngestionStatus;
  source_url?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  updated_at: string;
  last_indexed_at?: string | null;
}

type ModeTab = 'text' | 'url' | 'file';
type EditTarget = 'new' | string | null;

export function AiKnowledgeCard({
  accountId,
  canEdit,
  hasEmbeddingsKey,
}: {
  accountId: string | null;
  canEdit: boolean;
  hasEmbeddingsKey: boolean;
}) {
  const [docs, setDocs] = useState<DocSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditTarget>(null);
  const [addMode, setAddMode] = useState<ModeTab>('file');
  const [searchQuery, setSearchQuery] = useState('');

  // Form states
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadedAccountIdRef = useRef<string | null>(null);
  const t = useTranslations('Settings.aiKnowledge');

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/knowledge/sources');
      const data = await res.json();
      if (res.ok) setDocs(data.sources ?? []);
      else toast.error(data.error ?? t('loadFailed'));
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!accountId || loadedAccountIdRef.current === accountId) return;
    loadedAccountIdRef.current = accountId;
    void fetchDocs();
  }, [accountId, fetchDocs]);

  const openNew = (mode: ModeTab) => {
    setAddMode(mode);
    setEditing('new');
    setTitle('');
    setContent('');
    setImportUrl('');
  };

  const cancelEdit = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setImportUrl('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const text = await file.text();
      const res = await fetch('/api/knowledge/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'file',
          fileName: file.name,
          mimeType: file.type || 'text/plain',
          size: file.size,
          buffer: text,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        if (data.warning) toast.warning(data.warning);
        else toast.success(`Uploaded and indexed ${file.name}`);
        cancelEdit();
        await fetchDocs();
      } else {
        toast.error(data.error ?? 'Upload failed');
      }
    } catch (err) {
      toast.error('Could not process file');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const saveTextOrUrl = async () => {
    if (addMode === 'url') {
      if (!importUrl.trim()) {
        toast.error(t('websiteUrlRequired'));
        return;
      }
      setImporting(true);
      try {
        const res = await fetch('/api/knowledge/sources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'url', url: importUrl.trim() }),
        });
        const data = await res.json();
        if (res.ok) {
          if (data.warning) toast.warning(data.warning);
          else toast.success(t('websiteImportSuccess'));
          cancelEdit();
          await fetchDocs();
        } else {
          toast.error(data.error ?? t('websiteImportFailed'));
        }
      } catch {
        toast.error(t('websiteImportFailed'));
      } finally {
        setImporting(false);
      }
      return;
    }

    if (!title.trim() || !content.trim()) {
      toast.error(t('titleContentRequired'));
      return;
    }

    setSaving(true);
    try {
      const isNew = editing === 'new';
      const res = await fetch(
        isNew ? '/api/knowledge/sources' : `/api/knowledge/sources/${editing}`,
        {
          method: isNew ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'text',
            title: title.trim(),
            content: content.trim(),
          }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        if (data.warning) toast.warning(data.warning);
        else toast.success(isNew ? t('saveSuccessNew') : t('saveSuccessUpdate'));
        cancelEdit();
        await fetchDocs();
      } else {
        toast.error(data.error ?? t('saveFailed'));
      }
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      const res = await fetch(`/api/knowledge/sources/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success(t('removeSuccess'));
        setDocs((d) => d.filter((x) => x.id !== id));
      } else {
        const data = await res.json();
        toast.error(data.error ?? t('removeFailed'));
      }
    } catch {
      toast.error(t('removeFailed'));
    }
  };

  const reindexAll = async () => {
    setReindexing(true);
    try {
      const res = await fetch('/api/ai/knowledge/reindex', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(t('reindexSuccess', { count: data.reindexed }));
        await fetchDocs();
      } else {
        toast.error(data.error ?? t('reindexFailed'));
      }
    } catch {
      toast.error(t('reindexFailed'));
    } finally {
      setReindexing(false);
    }
  };

  const filteredDocs = docs.filter(
    (d) =>
      d.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (d.file_name && d.file_name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const renderStatusBadge = (status?: IngestionStatus) => {
    switch (status) {
      case 'INDEXED':
        return (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600">
            <CheckCircle2 className="h-3 w-3" /> Indexed
          </span>
        );
      case 'PROCESSING':
      case 'PENDING':
        return (
          <span className="flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600">
            <Clock className="h-3 w-3 animate-spin" /> Processing
          </span>
        );
      case 'FAILED':
        return (
          <span className="flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
            <AlertCircle className="h-3 w-3" /> Failed
          </span>
        );
      default:
        return (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            Indexed
          </span>
        );
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BookOpen className="text-primary h-4 w-4" /> {t('title')}
        </CardTitle>
        <CardDescription>
          {t('description', {
            searchType: hasEmbeddingsKey
              ? t('semanticSearchOn')
              : t('keywordSearchOn'),
          })}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {loading ? (
          <div className="text-muted-foreground flex items-center py-4 text-sm">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t('loading')}
          </div>
        ) : (
          <>
            {/* Action Bar */}
            {canEdit && editing === null && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      openNew('file');
                      fileInputRef.current?.click();
                    }}
                    disabled={uploading}
                  >
                    <Upload className="mr-1.5 h-4 w-4" /> Upload Document
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept=".pdf,.docx,.txt,.md,.csv,.json"
                    onChange={handleFileUpload}
                  />

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openNew('url')}
                  >
                    <Globe className="mr-1.5 h-4 w-4" /> Import URL
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openNew('text')}
                  >
                    <Plus className="mr-1.5 h-4 w-4" /> Add Text
                  </Button>
                </div>

                {docs.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={reindexAll}
                    disabled={reindexing}
                  >
                    {reindexing ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="mr-1.5 h-4 w-4" />
                    )}
                    {t('reindex')}
                  </Button>
                )}
              </div>
            )}

            {/* Document Editor Form */}
            {editing !== null && (
              <div className="border-border space-y-3 rounded-lg border p-4 bg-muted/20">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <h4 className="font-medium text-sm text-foreground">
                    {addMode === 'file'
                      ? 'Upload File'
                      : addMode === 'url'
                        ? 'Import Website Link'
                        : 'Create Text Knowledge'}
                  </h4>
                  <Button variant="ghost" size="sm" onClick={cancelEdit}>
                    Cancel
                  </Button>
                </div>

                {addMode === 'url' && (
                  <div className="space-y-2">
                    <Label>{t('websiteUrlPlaceholder')}</Label>
                    <div className="flex gap-2">
                      <Input
                        value={importUrl}
                        onChange={(e) => setImportUrl(e.target.value)}
                        placeholder="https://example.com/docs"
                        disabled={importing}
                      />
                      <Button
                        onClick={saveTextOrUrl}
                        disabled={importing || !importUrl.trim()}
                      >
                        {importing && (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        )}
                        Import & Index
                      </Button>
                    </div>
                  </div>
                )}

                {addMode === 'text' && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="kb-title">{t('editDocTitle')}</Label>
                      <Input
                        id="kb-title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={t('editDocTitlePlaceholder')}
                        disabled={saving}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="kb-content">{t('editDocContent')}</Label>
                      <Textarea
                        id="kb-content"
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        placeholder={t('editDocContentPlaceholder')}
                        rows={6}
                        disabled={saving}
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" onClick={cancelEdit} disabled={saving}>
                        Cancel
                      </Button>
                      <Button onClick={saveTextOrUrl} disabled={saving}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Save & Index
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Filter Search */}
            {docs.length > 0 && editing === null && (
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search knowledge sources..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 text-xs"
                />
              </div>
            )}

            {/* Document List */}
            {docs.length === 0 && editing === null && (
              <p className="text-muted-foreground py-4 text-center text-sm">
                {t('noDocs')}
              </p>
            )}

            {filteredDocs.length > 0 && editing === null && (
              <ul className="divide-y divide-border rounded-md border border-border">
                {filteredDocs.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-muted/30"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {doc.type === 'url' ? (
                        <Globe className="h-4 w-4 shrink-0 text-sky-500" />
                      ) : doc.type === 'file' ? (
                        <FileText className="h-4 w-4 shrink-0 text-amber-500" />
                      ) : (
                        <BookOpen className="h-4 w-4 shrink-0 text-emerald-500" />
                      )}

                      <div className="min-w-0">
                        <p className="truncate font-medium text-sm text-foreground">
                          {doc.title}
                        </p>
                        <p className="text-muted-foreground text-[11px]">
                          {doc.source_url || doc.file_name || 'Direct Text Entry'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {renderStatusBadge(doc.status)}

                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                          onClick={() => void remove(doc.id)}
                          title="Delete source"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
