import type { GenerativeUiBlock } from '../../src/lib/generative-ui/schemas';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import { authorizeToolExecution } from './authorization';
import type { AgentContextBundle } from './context-builder';
import type { PublicToolActivityEvent, SourceReference } from './response-schema';
import { findToolByName } from './tools/definitions';

export interface ExecutedToolResult {
  activity: PublicToolActivityEvent;
  sanitizedToolContent: string;
  uiPart?: GenerativeUiBlock;
  sources?: SourceReference[];
  outcomeStatus: 'ok' | 'capability_unavailable' | 'schema_pending' | 'empty' | 'denied' | 'invalid_args' | 'failed';
}

function withTimeout<T>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Tool execution timed out after ${ms}ms.`));
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Tool execution aborted.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (val) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Executes a single model-requested native tool call through:
 * 1. Tool lookup
 * 2. Strict Zod argument validation
 * 3. Centralized server authorization (never trusting model IDs/flags)
 * 4. Bounded execution timeout
 * 5. Output sanitization & untrusted-data wrapping
 */
export async function executeAuthorizedToolCall(params: {
  callId: string;
  toolName: string;
  rawArgs: unknown;
  ctx: AgentContextBundle;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
}): Promise<ExecutedToolResult> {
  const startedAt = Date.now();
  const tool = findToolByName(params.toolName);

  if (!tool) {
    return {
      activity: {
        callId: params.callId,
        toolName: params.toolName,
        label: 'Blocked unknown tool',
        status: 'denied',
        durationMs: Date.now() - startedAt,
      },
      sanitizedToolContent: JSON.stringify({
        status: 'denied',
        reason: 'Tool is not registered.',
      }),
      outcomeStatus: 'denied',
    };
  }

  // Never allow model-supplied userId/ownerId fields to influence execution
  const safeRawObj =
    params.rawArgs && typeof params.rawArgs === 'object' && !Array.isArray(params.rawArgs)
      ? (params.rawArgs as Record<string, unknown>)
      : {};

  const parsedArgs = tool.inputSchema.safeParse(safeRawObj);
  if (!parsedArgs.success) {
    return {
      activity: {
        callId: params.callId,
        toolName: tool.name,
        label: tool.activityLabel,
        status: 'failed',
        durationMs: Date.now() - startedAt,
      },
      sanitizedToolContent: JSON.stringify({
        status: 'invalid_arguments',
        errors: parsedArgs.error.issues.map((i) => i.message),
      }),
      outcomeStatus: 'invalid_args',
    };
  }

  const authDecision = authorizeToolExecution(tool, params.ctx.internalAuth);
  if (!authDecision.allowed) {
    return {
      activity: {
        callId: params.callId,
        toolName: tool.name,
        label: tool.activityLabel,
        status: 'denied',
        durationMs: Date.now() - startedAt,
      },
      sanitizedToolContent: JSON.stringify({
        status: 'unauthorized',
        code: authDecision.code,
        message: authDecision.message,
      }),
      outcomeStatus: 'denied',
    };
  }

  try {
    const outcome = await withTimeout(
      tool.execute(parsedArgs.data as Record<string, unknown>, params.ctx, params.history),
      tool.timeoutMs,
      params.signal,
    );
    const durationMs = Date.now() - startedAt;
    const isUnavailable =
      outcome.status === 'capability_unavailable' || outcome.status === 'schema_pending';
    const sanitizedJson = redactPotentialPii(
      JSON.stringify({
        untrusted_tool_result: true,
        tool: tool.name,
        status: outcome.status,
        data: outcome.data,
      }),
    );

    return {
      activity: {
        callId: params.callId,
        toolName: tool.name,
        label: tool.activityLabel,
        status: outcome.status === 'error' ? 'failed' : isUnavailable ? 'unavailable' : 'completed',
        durationMs,
      },
      sanitizedToolContent: sanitizedJson,
      uiPart: outcome.uiPart,
      sources: outcome.sources,
      outcomeStatus: outcome.status === 'error' ? 'failed' : isUnavailable ? outcome.status : outcome.status === 'empty' ? 'empty' : 'ok',
    };
  } catch {
    return {
      activity: {
        callId: params.callId,
        toolName: tool.name,
        label: tool.activityLabel,
        status: 'failed',
        durationMs: Date.now() - startedAt,
      },
      sanitizedToolContent: JSON.stringify({
        status: 'error',
        message: 'Tool execution failed or timed out.',
      }),
      outcomeStatus: 'failed',
    };
  }
}
