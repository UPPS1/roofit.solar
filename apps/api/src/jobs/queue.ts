// Background job queue (BE-4.2).
//
// Two implementations behind one interface: pg-boss against Postgres (the API and `pnpm dev:worker`),
// and an inline queue that runs the handler in-process (WORKER_INLINE=true and tests).
/** Which attempt a job is on. A handler uses it to tell a retry from a first run (BE-6.1). */
export type JobContext = {
  /** 1 for the first run, 2 for the first retry, … */
  attempt: number;
  /** No retry follows if this attempt fails. */
  lastAttempt: boolean;
};

export type JobHandler<T> = (data: T, ctx: JobContext) => Promise<void>;

/** The context of a queue without retries: one attempt, which is also the last. */
export const SINGLE_ATTEMPT: JobContext = { attempt: 1, lastAttempt: true };

export type Queue = {
  readonly name: string;
  /** Registers the worker for a job. Call before `start()`. */
  work<T>(job: string, handler: JobHandler<T>): void;
  publish<T>(job: string, data: T): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
};

/**
 * Runs each job as soon as it is published, in the same process. A failing job is logged and
 * dropped: there are no retries, so tests stay deterministic.
 */
export function createInlineQueue(opts: { onError?: (job: string, err: unknown) => void } = {}): Queue {
  const handlers = new Map<string, JobHandler<unknown>>();
  // jobs in flight, so tests and shutdown can wait for them
  const running = new Set<Promise<void>>();

  return {
    name: 'inline',
    work(job, handler) {
      handlers.set(job, handler as JobHandler<unknown>);
    },
    async publish(job, data) {
      const handler = handlers.get(job);
      if (handler === undefined) return;
      const promise = handler(data, SINGLE_ATTEMPT).catch((err: unknown) => {
        opts.onError?.(job, err);
      });
      running.add(promise);
      void promise.then(
        () => running.delete(promise),
        () => running.delete(promise),
      );
    },
    start() {
      return Promise.resolve();
    },
    async stop() {
      await Promise.all([...running]);
    },
  };
}
