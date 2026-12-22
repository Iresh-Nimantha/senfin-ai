import { z } from 'zod';
import { authorizeToolExecution, type InternalAuthorizationContext } from './authorization';
import { AGENT_TOOL_CATALOG, type AgentToolSpec } from './tools/definitions';

export interface OpenAiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * Converts a Zod v4 input schema safely into clean OpenAI/Groq JSON Schema tool parameters.
 */
function zodToToolParameters(schema: z.ZodTypeAny): Record<string, unknown> {
  try {
    const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
    const copy = { ...jsonSchema };
    delete copy.$schema;
    return copy;
  } catch {
    return { type: 'object', properties: {}, additionalProperties: false };
  }
}

/**
 * Returns only the tools permitted for the current verified caller context.
 * Staff-only tools are never exposed to ordinary applicants.
 */
export function getPermittedToolsForContext(ctx: InternalAuthorizationContext): AgentToolSpec[] {
  return AGENT_TOOL_CATALOG.filter((tool) => {
    if (tool.staffOnly) {
      return false;
    }
    const check = authorizeToolExecution(tool, ctx);
    // Keep read-gated onboarding tools discoverable ONLY if caller meets verification level
    // (or explicitly allow get_verification_status / prepare_phone_verification for L1 users)
    if (!check.allowed && tool.requiredLevel >= 2 && !ctx.phoneVerified) {
      return false;
    }
    if (!check.allowed && tool.requiredLevel >= 1 && !ctx.isAuthenticated) {
      return false;
    }
    return true;
  });
}

// Groq rejects requests with >128 tools. Keep the prompt small even for verified
// applicants, ranking relevant operations before filling with general tools.
export function buildGroqNativeTools(ctx: InternalAuthorizationContext, topic = ''): OpenAiToolDefinition[] {
  const terms = new Set(topic.toLowerCase().split(/[^a-z]+/).filter(word => word.length > 2));
  const core = new Set(['get_next_action', 'get_verification_status', 'get_application_status',
    'get_required_documents', 'prepare_document_upload', 'prepare_phone_verification',
    'search_cds_knowledge', 'search_senfin_knowledge', 'get_pending_task']);
  const score = (name: string) => core.has(name) ? 100 :
    name.split('_').filter(word => terms.has(word)).length;
  return getPermittedToolsForContext(ctx)
    .sort((a, b) => score(b.name) - score(a.name))
    .slice(0, 48)
    .map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: zodToToolParameters(tool.inputSchema),
      },
    }));
}

export function getRegisteredToolNames(): string[] {
  return AGENT_TOOL_CATALOG.map((tool) => tool.name);
}
