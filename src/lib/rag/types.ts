// ============================================================
// Core types for Advanced RAG + Embeddings Knowledge Base
// ============================================================

export type SourceType = 'file' | 'url' | 'text';
export type IngestionStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'INDEXED'
  | 'FAILED'
  | 'UPDATING'
  | 'DELETED';

export type QueryIntent = 'KNOWLEDGE_BASE' | 'GENERAL' | 'CONVERSATIONAL';

export interface KnowledgeSource {
  id: string;
  accountId: string;
  type: SourceType;
  title: string;
  description?: string | null;
  sourceUrl?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  status: IngestionStatus;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  lastIndexedAt?: string | null;
  version: number;
  contentHash?: string | null;
  metadata: Record<string, unknown>;
}

export interface ChunkMetadata {
  sourceId: string;
  documentTitle: string;
  section?: string | null;
  pageNumber?: number | null;
  chunkIndex: number;
  tokenCount?: number | null;
  sourceUrl?: string | null;
  mimeType?: string | null;
  [key: string]: unknown;
}

export interface DocumentChunk {
  id?: string;
  sourceId: string;
  accountId: string;
  content: string;
  embedding?: number[] | null;
  chunkIndex: number;
  tokenCount?: number | null;
  pageNumber?: number | null;
  section?: string | null;
  metadata: ChunkMetadata;
  createdAt?: string;
}

export interface QueryClassification {
  intent: QueryIntent;
  rewrittenQuery: string;
  confidence: number;
  isFollowUp: boolean;
}

export interface RetrievalResult {
  chunkId: string;
  sourceId: string;
  documentTitle: string;
  content: string;
  pageNumber?: number | null;
  section?: string | null;
  sourceUrl?: string | null;
  score: number;
  metadata: ChunkMetadata;
}

export interface RerankResult extends RetrievalResult {
  rerankScore: number;
}

export interface SourceCitation {
  sourceId: string;
  title: string;
  type?: SourceType | string;
  url?: string | null;
  page?: number | null;
  section?: string | null;
  relevanceScore: number;
}

export type ResponseType =
  | 'knowledge_base'
  | 'general'
  | 'conversational'
  | 'mixed'
  | 'insufficient_context';

export interface StructuredRAGResponse {
  answer: string;
  type: ResponseType;
  confidence: number;
  sources: SourceCitation[];
  handoffNeeded: boolean;
  metadata: {
    intent: QueryIntent;
    rewrittenQuery: string;
    retrievalCount: number;
    retrievalTimeMs: number;
    generationTimeMs: number;
  };
}

export interface IngestionResult {
  sourceId: string;
  chunksCount: number;
  status: IngestionStatus;
  warning?: string;
}
