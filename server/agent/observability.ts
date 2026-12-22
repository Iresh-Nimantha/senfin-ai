export interface SanitizedAgentExecutionEvent {
  requestId: string;
  conversationIdHash: string | null;
  timestampIso: string;
  model: string | null;
  personaVersion: string;
  intentV2: string;
  language: string;
  toolNames: string[];
  toolDurationsMs: Record<string, number>;
  toolOutcomes: Record<string, string>;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  responseDurationMs: number;
  errorClassification: string | null;
  retryCount: number;
  aborted: boolean;
}

const MAX_RING_SIZE = 100;
const GLOBAL_OBS_KEY = '__senfin_agent_observability_ring__';

function getRing(): SanitizedAgentExecutionEvent[] {
  const g = globalThis as Record<string, unknown>;
  if (!Array.isArray(g[GLOBAL_OBS_KEY])) {
    g[GLOBAL_OBS_KEY] = [];
  }
  return g[GLOBAL_OBS_KEY] as SanitizedAgentExecutionEvent[];
}

/**
 * Records sanitized execution metadata only.
 * NEVER records raw OTPs, credentials, full phone numbers, NICs, bank accounts, or prompt text.
 */
export function recordAgentExecutionEvent(event: SanitizedAgentExecutionEvent): void {
  const ring = getRing();
  ring.unshift(event);
  if (ring.length > MAX_RING_SIZE) {
    ring.length = MAX_RING_SIZE;
  }
}

export function getSanitizedAgentEvents(limit = 40): SanitizedAgentExecutionEvent[] {
  const ring = getRing();
  return ring.slice(0, Math.max(1, Math.min(MAX_RING_SIZE, limit)));
}

export function clearSanitizedAgentEventsForTest(): void {
  getRing().length = 0;
}
