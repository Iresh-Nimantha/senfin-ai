# Structured Response Contract & SSE Stream Protocol

Defined in `server/agent/response-schema.ts`.

## SSE Events (`POST /api/chat` with `Accept: text/event-stream`)
| Event | Payload | Purpose |
| --- | --- | --- |
| `meta` | `messageId`, `conversationId`, `intent`, `intentV2`, `language`, `model`, `origin` | Initial turn metadata |
| `tool_start` | `activity` (`callId`, `toolName`, `label`, `status: "running"`) | Real tool execution started |
| `tool_end` | `activity` (adds final `status` & `durationMs`) | Real tool execution finished |
| `token` | `delta` | Real streamed text chunk from Groq |
| `ui_part` | `block` (`GenerativeUiBlock`) | Backend-generated, Zod-validated UI component |
| `sources` | `sources[]` (`SourceReference`) | Grounded citation metadata |
| `suggestions` | `suggestions[]` (`SuggestedQuestion`) | 2–4 allowed-action-filtered follow-up chips |
| `done` | `response` (`AgentResponseContract`), `guest`, `authenticated` | Final turn contract & `pendingTask` |
| `error` | `error`, `code`, `retryable`, `guest` | Honest failure notice & guest rollback info |

If `Accept` does not include `text/event-stream`, `POST /api/chat` returns the identical `AgentResponseContract` as JSON.

## Generative UI Allowlist
All `uiParts` are validated against the 21 strict Zod schemas in `src/lib/generative-ui/schemas.ts`. Unknown types or malformed props are dropped silently. Arbitrary HTML/JS from model text is never rendered.
