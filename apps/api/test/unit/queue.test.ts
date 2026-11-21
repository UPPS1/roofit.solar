// BE-4.2: the inline queue used in development and tests.
import { describe, expect, it, vi } from 'vitest';
import { createInlineQueue } from '../../src/jobs/queue';

describe('inline queue (BE-4.2)', () => {
  it('runs the handler of a published job', async () => {
    const queue = createInlineQueue();
    const seen: unknown[] = [];
    queue.work('job', (data) => {
      seen.push(data);
      return Promise.resolve();
    });
    await queue.start();

    await queue.publish('job', { requestId: 'r1' });
    expect(seen).toEqual([{ requestId: 'r1' }]);
  });

  it('ignores a job nobody handles', async () => {
    const queue = createInlineQueue();
    await expect(queue.publish('unknown', {})).resolves.toBeUndefined();
  });

  it('reports a failing job instead of rejecting the publisher', async () => {
    const onError = vi.fn();
    const queue = createInlineQueue({ onError });
    queue.work('job', () => Promise.reject(new Error('boom')));

    await expect(queue.publish('job', {})).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith('job', expect.any(Error));
  });

  it('runs each job once, as its first and last attempt (no retries, BE-6.1)', async () => {
    const queue = createInlineQueue();
    const contexts: unknown[] = [];
    queue.work('job', (_data, ctx) => {
      contexts.push(ctx);
      return Promise.resolve();
    });
    await queue.publish('job', {});
    expect(contexts).toEqual([{ attempt: 1, lastAttempt: true }]);
  });
});
