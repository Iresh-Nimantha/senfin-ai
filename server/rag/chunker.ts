import crypto from 'node:crypto';

export type KnowledgeLanguage = 'en' | 'si' | 'ta';
export type KnowledgeSourceType =
  | 'cds_guide'
  | 'senfin_info'
  | 'broker_faq'
  | 'document_requirement'
  | 'validation_guidance'
  | 'approved_policy';

export interface KnowledgeDocumentInput {
  sourceKey: string;
  title: string;
  sourceType: KnowledgeSourceType;
  language: KnowledgeLanguage;
  versionLabel: string;
  approvalStatus: 'draft' | 'pending_review' | 'approved' | 'published' | 'superseded' | 'rejected';
  content: string;
  sectionRef?: string;
  pageRef?: number;
  metadata?: Record<string, string | number | boolean>;
}

export interface KnowledgeChunkRecord {
  id: string;
  sourceKey: string;
  title: string;
  sourceType: KnowledgeSourceType;
  language: KnowledgeLanguage;
  versionLabel: string;
  approvalStatus: KnowledgeDocumentInput['approvalStatus'];
  sectionRef: string;
  pageRef: number | null;
  content: string;
  contentSha256: string;
  embeddingModel: string | null;
  embedding: number[] | null;
}

const PRIVATE_APPLICANT_PATTERNS: RegExp[] = [
  /\b(?:nic|national\s+id)\s*[:#=]\s*(?:\d{9}[vVxX]|\d{12})/i,
  /\bapplication_id\b\s*[:=]/i,
  /\baccount_number\b\s*[:=]\s*\d{6,}/i,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
  /\b\+94\s?\d{9}\b/,
  /\b07\d{8}\b/,
];

/**
 * Blocks private applicant KYC/PII from ever being ingested into the shared knowledge base.
 */
export function assertPublicKnowledgeSafe(content: string): void {
  for (const pattern of PRIVATE_APPLICANT_PATTERNS) {
    if (pattern.test(content)) {
      throw new Error(
        'Knowledge ingestion rejected: content appears to contain private applicant KYC/PII.',
      );
    }
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Deterministic section- and paragraph-aware chunker for approved public EN/SI/TA knowledge.
 */
export function chunkApprovedKnowledge(
  doc: KnowledgeDocumentInput,
  options?: { maxChars?: number; overlapChars?: number },
): KnowledgeChunkRecord[] {
  assertPublicKnowledgeSafe(doc.content);
  const maxChars = Math.max(200, options?.maxChars ?? 900);
  const overlapChars = Math.min(Math.max(0, options?.overlapChars ?? 120), Math.floor(maxChars / 3));
  const normalized = doc.content.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      for (let start = 0; start < para.length; start += maxChars - overlapChars) {
        const slice = para.slice(start, start + maxChars).trim();
        if (slice) chunks.push(slice);
      }
      continue;
    }

    if (!current) {
      current = para;
    } else if (current.length + 2 + para.length <= maxChars) {
      current = `${current}\n\n${para}`;
    } else {
      chunks.push(current.trim());
      const tail = overlapChars > 0 ? current.slice(-overlapChars).trim() : '';
      current = tail ? `${tail}\n\n${para}` : para;
    }
  }
  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks.map((text, idx) => {
    const sectionRef = doc.sectionRef
      ? `${doc.sectionRef} · chunk ${idx + 1}`
      : `section ${idx + 1}`;
    return {
      id: `${doc.sourceKey}@${doc.versionLabel}#${idx + 1}`,
      sourceKey: doc.sourceKey,
      title: doc.title,
      sourceType: doc.sourceType,
      language: doc.language,
      versionLabel: doc.versionLabel,
      approvalStatus: doc.approvalStatus,
      sectionRef,
      pageRef: doc.pageRef ?? null,
      content: text,
      contentSha256: sha256Hex(text),
      embeddingModel: null,
      embedding: null,
    };
  });
}
