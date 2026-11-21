// Drives one Claude Managed Agents session (AI-1): create → stream → kickoff → answer custom tool
// calls → stop when the agent is done → archive. The agent and its environment exist already
// (AI_AGENT_ID, AI_ENVIRONMENT_ID, created by `pnpm --filter @roofit/api ai:setup`).
//
// Rules from the Managed Agents docs:
// - open the stream before sending the kickoff, otherwise early events are missed;
// - `session.status_idle` with `requires_action` means "waiting for a tool result": keep going;
//   any other stop reason (end_turn, retries_exhausted, budget_reached, refusal) ends the run;
// - SSE has no replay: after a dropped connection read the event history first, answer tool
//   calls that have no result yet, then follow the live stream again (deduplicated by event id);
// - the stream reports idle slightly before the session does: wait until it is not `running`
//   before archiving.
import type Anthropic from '@anthropic-ai/sdk';
import type {
  BetaManagedAgentsSessionEvent,
  BetaManagedAgentsStreamSessionEvents,
  BetaManagedAgentsUserCustomToolResultEventParams,
  BetaManagedAgentsUserMessageEventParams,
} from '@anthropic-ai/sdk/resources/beta/sessions/events';
import type { SessionCreateParams } from '@anthropic-ai/sdk/resources/beta/sessions/sessions';

// preview deltas (event_start/event_delta) carry no id and are only sent on request
type AnyEvent = Extract<BetaManagedAgentsStreamSessionEvents, { id: string }> | BetaManagedAgentsSessionEvent;
export type ToolResultContent = NonNullable<BetaManagedAgentsUserCustomToolResultEventParams['content']>;
export type KickoffContent = BetaManagedAgentsUserMessageEventParams['content'];

/** The part of the SDK the runner uses: small enough to fake in tests. */
export type SessionsApi = {
  create(params: SessionCreateParams): Promise<{ id: string }>;
  stream(sessionId: string, signal: AbortSignal): Promise<AsyncIterable<AnyEvent>>;
  history(sessionId: string): AsyncIterable<AnyEvent>;
  send(
    sessionId: string,
    events: (
      | BetaManagedAgentsUserMessageEventParams
      | BetaManagedAgentsUserCustomToolResultEventParams
      | { type: 'user.interrupt' }
    )[],
  ): Promise<void>;
  retrieve(sessionId: string): Promise<{ status: string; listCostCents: number | null }>;
  archive(sessionId: string): Promise<void>;
};

export function sdkSessions(client: Anthropic): SessionsApi {
  const sessions = client.beta.sessions;
  return {
    async create(params) {
      return sessions.create(params);
    },
    async stream(sessionId, signal) {
      const stream = await sessions.events.stream(sessionId, {}, { signal });
      return (async function* () {
        for await (const event of stream) if ('id' in event) yield event as AnyEvent;
      })();
    },
    history(sessionId) {
      return sessions.events.list(sessionId);
    },
    async send(sessionId, events) {
      await sessions.events.send(sessionId, { events });
    },
    async retrieve(sessionId) {
      const s = await sessions.retrieve(sessionId);
      const cost = s.usage?.list_cost;
      return { status: s.status, listCostCents: cost ? Number(cost.amount) : null };
    },
    async archive(sessionId) {
      await sessions.archive(sessionId);
    },
  };
}

export type ToolHandler = (
  name: string,
  input: Record<string, unknown>,
) => Promise<{ content: ToolResultContent; isError?: boolean }>;

export type SessionRun = {
  sessionId: string;
  /** Why the agent stopped: end_turn, budget_reached, retries_exhausted, refusal, terminated, timeout. */
  stopReason: string;
  /** List-price cost of the session in US cents, when the platform reported it. */
  listCostCents: number | null;
  /** Errors the session reported on the way (`session.error`). */
  errors: string[];
};

export type RunOptions = {
  agentId: string;
  environmentId: string;
  budgetCents: number;
  timeoutMs: number;
  title: string;
  metadata: Record<string, string>;
  /** Reconnects after a dropped stream before giving up. */
  maxReconnects?: number;
  log?: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void };
};

class Timeout extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runAgentSession(
  api: SessionsApi,
  opts: RunOptions,
  kickoff: KickoffContent,
  onTool: ToolHandler,
): Promise<SessionRun> {
  const session = await api.create({
    agent: opts.agentId,
    environment_id: opts.environmentId,
    title: opts.title,
    metadata: opts.metadata,
    budget: { type: 'limit', max_list_cost: { amount: String(opts.budgetCents), currency: 'USD' } },
  });
  const sessionId = session.id;
  const seen = new Set<string>();
  const answered = new Set<string>();
  const errors: string[] = [];
  let listCostCents: number | null = null;
  let stopReason: string | null = null;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Timeout());
  }, opts.timeoutMs);

  /** Handles one event; returns true when the run is over. */
  const handle = async (event: AnyEvent): Promise<boolean> => {
    switch (event.type) {
      case 'agent.custom_tool_use': {
        if (answered.has(event.id)) return false;
        answered.add(event.id);
        let result: { content: ToolResultContent; isError?: boolean };
        try {
          result = await onTool(event.name, event.input);
        } catch (err) {
          result = { content: [{ type: 'text', text: `Tool failed: ${String(err)}` }], isError: true };
        }
        await api.send(sessionId, [
          {
            type: 'user.custom_tool_result',
            custom_tool_use_id: event.id,
            content: result.content,
            is_error: result.isError ?? false,
          },
        ]);
        return false;
      }
      case 'user.custom_tool_result':
        answered.add(event.custom_tool_use_id);
        return false;
      case 'session.usage': {
        const cost = event.usage.list_cost;
        if (cost) listCostCents = Number(cost.amount);
        return false;
      }
      case 'session.error':
        errors.push(JSON.stringify(event.error).slice(0, 500));
        return false;
      case 'session.status_idle':
        if (event.stop_reason.type === 'requires_action') return false;
        stopReason = event.stop_reason.type;
        return true;
      case 'session.status_terminated':
      case 'session.deleted':
        stopReason = 'terminated';
        return true;
      default:
        return false;
    }
  };

  const follow = async (stream: AsyncIterable<AnyEvent>): Promise<boolean> => {
    for await (const event of stream) {
      if (seen.has(event.id)) {
        // a terminal event seen in the history still ends the run
        if (event.type === 'session.status_terminated') return true;
        continue;
      }
      seen.add(event.id);
      if (await handle(event)) return true;
    }
    return false;
  };

  try {
    // stream first, then kickoff
    let stream = await api.stream(sessionId, controller.signal);
    await api.send(sessionId, [{ type: 'user.message', content: kickoff }]);
    let reconnects = 0;
    for (;;) {
      let done = false;
      try {
        done = await follow(stream);
      } catch (err) {
        if (controller.signal.aborted) throw controller.signal.reason;
        opts.log?.warn({ sessionId, err: String(err) }, 'refiner: stream dropped');
      }
      if (done) break;
      if (reconnects >= (opts.maxReconnects ?? 3)) {
        stopReason = 'stream_lost';
        break;
      }
      reconnects++;
      // reconnect: open the live stream first (it buffers), then catch up from the history:
      // results already sent first, so that no tool call is answered twice
      stream = await api.stream(sessionId, controller.signal);
      const history: AnyEvent[] = [];
      for await (const event of api.history(sessionId)) history.push(event);
      for (const event of history) {
        if (event.type === 'user.custom_tool_result') answered.add(event.custom_tool_use_id);
      }
      let over = false;
      for (const event of history) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        // the kickoff is the only user message, so a final idle in the history is the end
        if (await handle(event)) over = true;
      }
      if (over) break;
    }
  } catch (err) {
    if (err instanceof Timeout || controller.signal.reason instanceof Timeout) {
      stopReason = 'timeout';
      await api.send(sessionId, [{ type: 'user.interrupt' }]).catch(() => undefined);
    } else {
      throw err;
    }
  } finally {
    clearTimeout(timer);
  }

  // the session's own status lags behind the stream; archive once it has settled
  let final: { status: string; listCostCents: number | null } | null = null;
  for (let i = 0; i < 10; i++) {
    final = await api.retrieve(sessionId).catch(() => null);
    if (final === null || final.status !== 'running') break;
    await sleep(300);
  }
  if (final?.listCostCents != null) listCostCents = final.listCostCents;
  if (final !== null && final.status !== 'running') {
    await api.archive(sessionId).catch((err: unknown) => {
      opts.log?.warn({ sessionId, err: String(err) }, 'refiner: archive failed');
    });
  }

  return { sessionId, stopReason: stopReason ?? 'unknown', listCostCents, errors };
}
