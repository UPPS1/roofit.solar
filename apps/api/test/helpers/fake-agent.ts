// Fakes for the AI refiner (AI-1): a scripted Managed Agents session API and an orthophoto service,
// so the runner, the tools and the job are tested without network or cost.
import sharp from 'sharp';
import type { SessionsApi } from '../../src/ai/refiner/session';
import type { OrthophotoProvider, PixelFrame } from '../../src/providers/imagery/orthophoto';

type Ev = { type: string; [k: string]: unknown };
type Sent = Parameters<SessionsApi['send']>[1][number];

/** What the scripted agent emits in answer to each event the runner sends. */
export type AgentScript = (sent: Sent, state: { toolCalls: number }) => Ev[];

export const toolUse = (name: string, input: Record<string, unknown>): Ev => ({
  type: 'agent.custom_tool_use',
  name,
  input,
  processed_at: '2026-11-21T10:00:00Z',
});
export const idle = (reason: string, eventIds: string[] = []): Ev => ({
  type: 'session.status_idle',
  stop_reason: reason === 'requires_action' ? { type: reason, event_ids: eventIds } : { type: reason },
  stop_details: null,
  processed_at: '2026-11-21T10:00:00Z',
});
export const usage = (cents: number): Ev => ({
  type: 'session.usage',
  usage: { list_cost: { amount: String(cents), currency: 'USD' } },
  processed_at: '2026-11-21T10:00:00Z',
});

export type FakeSessions = SessionsApi & {
  sent: Sent[];
  created: Parameters<SessionsApi['create']>[0][];
  archived: string[];
  streamsOpened: number;
};

/**
 * Every event the agent emits goes to the history and to the open stream (if any), like SSE.
 * `dropFirstStreamAfter: n` ends the first stream with an error after n events.
 */
export function fakeSessions(
  script: AgentScript,
  opts: { dropFirstStreamAfter?: number; listCostCents?: number | null } = {},
): FakeSessions {
  const history: (Ev & { id: string })[] = [];
  let n = 0;
  let stream: { push: (e: Ev & { id: string }) => void; fail: (err: Error) => void } | null = null;
  const state = { toolCalls: 0 };
  const sent: Sent[] = [];

  const emit = (events: Ev[]) => {
    for (const e of events) {
      const withId: Ev & { id: string } = { ...e, id: `sevt_${++n}` };
      if (withId.type === 'session.status_idle') {
        const reason = withId.stop_reason as { type: string; event_ids?: string[] };
        if (reason.type === 'requires_action' && reason.event_ids?.length === 0) {
          // point at the open tool calls, like the platform does
          reason.event_ids = history.filter((h) => h.type === 'agent.custom_tool_use').map((h) => h.id);
        }
      }
      history.push(withId);
      stream?.push(withId);
    }
  };

  const api: FakeSessions = {
    sent,
    created: [],
    archived: [],
    streamsOpened: 0,
    async create(params) {
      api.created.push(params);
      return { id: 'sesn_fake' };
    },
    async stream(_id, signal) {
      api.streamsOpened++;
      const first = api.streamsOpened === 1;
      let delivered = 0;
      const queue: (Ev & { id: string })[] = [];
      let wake: (() => void) | null = null;
      let error: Error | null = null;
      stream = {
        push: (e) => {
          queue.push(e);
          wake?.();
        },
        fail: (err) => {
          error = err;
          wake?.();
        },
      };
      signal.addEventListener('abort', () => stream?.fail(new Error('aborted')));
      return (async function* () {
        for (;;) {
          if (first && opts.dropFirstStreamAfter !== undefined && delivered >= opts.dropFirstStreamAfter) {
            stream = null;
            throw new Error('stream dropped');
          }
          if (queue.length > 0) {
            delivered++;
            yield queue.shift() as never;
            continue;
          }
          if (error) throw error;
          await new Promise<void>((r) => (wake = r));
          wake = null;
        }
      })();
    },
    async *history() {
      for (const e of [...history]) yield e as never;
    },
    async send(_id, events) {
      for (const e of events) {
        sent.push(e);
        // client events show up in the history too (the runner reads tool results from it)
        if (e.type === 'user.custom_tool_result') {
          history.push({ ...e, id: `sevt_${++n}`, processed_at: null } as never);
          state.toolCalls++;
        }
        emit(script(e, state));
      }
    },
    async retrieve() {
      return { status: 'idle', listCostCents: opts.listCostCents ?? null };
    },
    async archive(id) {
      api.archived.push(id);
    },
  };
  return api;
}

/**
 * Answers every GetMap with a grey JPEG of the requested size, and the height layer with a
 * transparent PNG (or fails it with `heights: 'fail'`); records the frames.
 */
export function fakeImagery(
  opts: { heights?: 'ok' | 'fail' | 'none' } = {},
): OrthophotoProvider & { frames: PixelFrame[] } {
  const frames: PixelFrame[] = [];
  const heights = opts.heights ?? 'ok';
  return {
    name: 'fake',
    attribution: 'Testfoto',
    frames,
    async fetch(frame) {
      frames.push(frame);
      return sharp({
        create: { width: frame.widthPx, height: frame.heightPx, channels: 3, background: '#556' },
      })
        .jpeg()
        .toBuffer();
    },
    ...(heights === 'none'
      ? {}
      : {
          async heights(_frame: PixelFrame) {
            if (heights === 'fail') throw new Error('nDSM down');
            return sharp({
              create: { width: 40, height: 36, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
            })
              .png()
              .toBuffer();
          },
        }),
  };
}

/** A scripted agent that zooms once, submits `submission` and ends its turn. */
export function zoomThenSubmit(submission: Record<string, unknown>, costCents = 42): AgentScript {
  return (sent, state) => {
    if (sent.type === 'user.message') {
      return [toolUse('zoom_image', { box: [100, 100, 300, 260] }), idle('requires_action')];
    }
    if (sent.type === 'user.custom_tool_result') {
      if (state.toolCalls === 1) return [toolUse('submit_refinement', submission), idle('requires_action')];
      if (sent.is_error) return [toolUse('submit_refinement', submission), idle('requires_action')];
      return [
        { type: 'agent.message', content: [{ type: 'text', text: 'Valmis.' }], processed_at: 'x' },
        usage(costCents),
        idle('end_turn'),
      ];
    }
    return [];
  };
}
