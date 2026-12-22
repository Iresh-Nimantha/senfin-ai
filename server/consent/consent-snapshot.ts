import crypto from 'node:crypto';
import {
  CONSENT_SNAPSHOT_SCHEMA_VERSION,
  type ConsentAcceptanceRecord,
} from './types';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = canonicalize((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

/**
 * Generates a deterministic SHA-256 hash over active consent records for snapshot binding.
 * Excludes volatile acceptance timestamps so content equivalence checks remain deterministic.
 */
export function buildConsentBundleSnapshot(records: readonly ConsentAcceptanceRecord[]): {
  schemaVersion: string;
  entries: Array<{
    consentKey: string;
    accepted: boolean;
    textVersion: string;
    contentHash: string;
    language: string;
    applicationSnapshotHash: string | null;
    status: string;
  }>;
  bundleHash: string;
} {
  const entries = [...records]
    .filter((r) => r.status === 'active')
    .sort((a, b) => a.consentKey.localeCompare(b.consentKey))
    .map((r) => ({
      consentKey: r.consentKey,
      accepted: r.accepted,
      textVersion: r.textVersion,
      contentHash: r.contentHash,
      language: r.language,
      applicationSnapshotHash: r.applicationSnapshotHash,
      status: r.status,
    }));

  const canonical = canonicalize({
    schemaVersion: CONSENT_SNAPSHOT_SCHEMA_VERSION,
    entries,
  });
  const bundleHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(canonical), 'utf8')
    .digest('hex');

  return {
    schemaVersion: CONSENT_SNAPSHOT_SCHEMA_VERSION,
    entries,
    bundleHash,
  };
}
