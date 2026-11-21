// Background job queue (BE-4.2).
//
// Two implementations behind one interface: pg-boss against Postgres (the API and `pnpm dev:worker`),
// and an inline queue that runs the handler in-process (WORKER_INLINE=true and tests).
export type JobHandler<T> = (data: T) => Promise<void>;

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
      const promise = handler(data).catch((err: unknown) => {
        opts.onError?.(job, err);
      });
      running.add(promise);
      await promise;
      running.delete(promise);
    },
    start() {
      return Promise.resolve();
    },
    async stop() {
      await Promise.all([...running]);
    },
  };
}
