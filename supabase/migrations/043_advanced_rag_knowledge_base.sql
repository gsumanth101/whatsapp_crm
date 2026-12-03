-- ============================================================
-- 043_advanced_rag_knowledge_base.sql
--
-- Upgrades the AI Knowledge Base tables and RPCs to support:
--  - Multi-source types (file, url, text)
--  - Document ingestion status tracking & hash versioning
--  - Extended chunk metadata (page numbers, sections, token counts, jsonb metadata)
--  - Hybrid Reciprocal Rank Fusion (RRF) search combining semantic distance & FTS
-- ============================================================

-- Add multi-source & status columns to ai_knowledge_documents
ALTER TABLE ai_knowledge_documents
  ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS file_name text,
  ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS file_size bigint,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'INDEXED',
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS content_hash text,
  ADD COLUMN IF NOT EXISTS last_indexed_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- Add check constraint for status & type if not present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ai_knowledge_documents_type_check'
  ) THEN
    ALTER TABLE ai_knowledge_documents
      ADD CONSTRAINT ai_knowledge_documents_type_check
      CHECK (type IN ('file', 'url', 'text'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ai_knowledge_documents_status_check'
  ) THEN
    ALTER TABLE ai_knowledge_documents
      ADD CONSTRAINT ai_knowledge_documents_status_check
      CHECK (status IN ('PENDING', 'PROCESSING', 'INDEXED', 'FAILED', 'UPDATING', 'DELETED'));
  END IF;
END $$;

-- Add chunk metadata columns to ai_knowledge_chunks
ALTER TABLE ai_knowledge_chunks
  ADD COLUMN IF NOT EXISTS token_count integer,
  ADD COLUMN IF NOT EXISTS page_number integer,
  ADD COLUMN IF NOT EXISTS section text,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Hybrid RRF Search RPC
-- Combines cosine similarity distance (semantic) and ts_rank (lexical FTS)
-- using Reciprocal Rank Fusion (RRF constant k=60).
CREATE OR REPLACE FUNCTION public.match_ai_knowledge_hybrid(
  p_account_id      uuid,
  p_query_text      text,
  p_query_embedding text DEFAULT NULL,
  p_match_count     integer DEFAULT 10
)
RETURNS TABLE (
  id           uuid,
  document_id  uuid,
  content      text,
  page_number  integer,
  section      text,
  metadata     jsonb,
  score        real
) AS $$
DECLARE
  v_has_embedding boolean := (p_query_embedding IS NOT NULL AND length(trim(p_query_embedding)) > 0);
BEGIN
  RETURN QUERY
  WITH semantic_matches AS (
    SELECT
      c.id AS chunk_id,
      ROW_NUMBER() OVER (ORDER BY c.embedding <=> p_query_embedding::vector(1536)) AS sem_rank
    FROM ai_knowledge_chunks c
    WHERE v_has_embedding
      AND c.account_id = p_account_id
      AND c.embedding IS NOT NULL
    ORDER BY c.embedding <=> p_query_embedding::vector(1536)
    LIMIT GREATEST(p_match_count * 2, 20)
  ),
  fts_matches AS (
    SELECT
      c.id AS chunk_id,
      ROW_NUMBER() OVER (ORDER BY ts_rank(c.fts, plainto_tsquery('simple', p_query_text)) DESC) AS fts_rank
    FROM ai_knowledge_chunks c
    WHERE c.account_id = p_account_id
      AND c.fts @@ plainto_tsquery('simple', p_query_text)
    ORDER BY ts_rank(c.fts, plainto_tsquery('simple', p_query_text)) DESC
    LIMIT GREATEST(p_match_count * 2, 20)
  ),
  fused AS (
    SELECT
      coalesce(s.chunk_id, f.chunk_id) AS chunk_id,
      (coalesce(1.0 / (60.0 + s.sem_rank), 0.0) + coalesce(1.0 / (60.0 + f.fts_rank), 0.0))::real AS fused_score
    FROM semantic_matches s
    FULL OUTER JOIN fts_matches f ON s.chunk_id = f.chunk_id
  )
  SELECT
    c.id,
    c.document_id,
    c.content,
    c.page_number,
    c.section,
    c.metadata,
    f.fused_score AS score
  FROM fused f
  JOIN ai_knowledge_chunks c ON c.id = f.chunk_id
  ORDER BY f.fused_score DESC
  LIMIT GREATEST(p_match_count, 1);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- Lock down EXECUTE on new hybrid RPC
REVOKE ALL ON FUNCTION public.match_ai_knowledge_hybrid(uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_ai_knowledge_hybrid(uuid, text, text, integer) TO authenticated, service_role;
