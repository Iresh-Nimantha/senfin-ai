import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  WORKFLOW_RULES_VERSION,
  type WorkflowEventRecord,
  type WorkflowEventType,
} from './types';

const seenEventKeys = new Set<string>();
const MAX_LOCAL_EVENT_RING = 200;
const localSanitizedEventRing: WorkflowEventRecord[] = [];

const BLOCKED_AUDIT_KEYS = /nic|passport|bank|account|otp|token|secret|password|key|phone/i;

function sanitizeEventPayload(
  raw: Record<string, string | number | boolean | null | string[]>,
): Record<string, string | number | boolean | null | string[]> {
  const safe: Record<string, string | number | boolean | null | string[]> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (BLOCKED_AUDIT_KEYS.test(k)) {
      continue;
    }
    safe[k] = v;
  }
  return safe;
}

/**
 * Emits a structured, idempotent, sanitized workflow event.
 * Maps safely into shared `senfin_audit_events` when Supabase access is permitted.
 */
export async function emitWorkflowEvent(params: {
  supabase: SupabaseClient | null;
  eventType: WorkflowEventType;
  idempotencyKey: string;
  applicationId: string | null;
  actorUserId: string | null;
  actorRole: WorkflowEventRecord['actorRole'];
  payload?: Record<string, string | number | boolean | null | string[]>;
}): Promise<{ recorded: boolean; duplicate: boolean; event: WorkflowEventRecord }> {
  const compositeKey = `${params.eventType}:${params.idempotencyKey}`;
  if (seenEventKeys.has(compositeKey)) {
    const existing = localSanitizedEventRing.find((e) => e.idempotencyKey === compositeKey);
    if (existing) {
      return { recorded: false, duplicate: true, event: existing };
    }
  }

  const event: WorkflowEventRecord = {
    eventId: `evt-${crypto.randomUUID()}`,
    idempotencyKey: compositeKey,
    eventType: params.eventType,
    applicationId: params.applicationId,
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    rulesVersion: WORKFLOW_RULES_VERSION,
    occurredAtIso: new Date().toISOString(),
    payload: sanitizeEventPayload(params.payload ?? {}),
  };

  seenEventKeys.add(compositeKey);
  localSanitizedEventRing.push(event);
  if (localSanitizedEventRing.length > MAX_LOCAL_EVENT_RING) {
    localSanitizedEventRing.shift();
  }

  if (params.supabase && params.actorUserId) {
    try {
      await params.supabase.from('senfin_audit_events').insert({
        application_id: params.applicationId,
        actor_id: params.actorUserId,
        event_type: params.eventType,
        payload: {
          ...event.payload,
          idempotencyKey: compositeKey,
          rulesVersion: event.rulesVersion,
          actorRole: event.actorRole,
        },
      });
    } catch {
      // Non-blocking audit persistence: RLS or schema drift must not fabricate success
    }
  }

  return { recorded: true, duplicate: false, event };
}

export function getRecentWorkflowEventsForTest(): readonly WorkflowEventRecord[] {
  return [...localSanitizedEventRing];
}

export function clearWorkflowEventsForTest(): void {
  seenEventKeys.clear();
  localSanitizedEventRing.length = 0;
}
