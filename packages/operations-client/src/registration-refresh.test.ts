import {afterEach, expect, it, vi} from 'vitest';
import {createRegistrationRefresh, registrationRefresh as policy} from './registration-refresh.js';

afterEach(() => {vi.useRealTimers();});

it('shares an active read, but never lets a pre-save response replace a fresh one', async () => {
  const queue = createRegistrationRefresh();
  const reads: AbortSignal[] = [];
  const read = vi.fn(async (signal: AbortSignal) => { reads.push(signal); });
  const first = queue.run('roster', read);
  expect(queue.run('roster', read)).toBe(first);
  queue.invalidate('roster');
  const fresh = queue.run('roster', read);
  expect(reads.map(s => s.aborted)).toEqual([true, false]);
  await Promise.all([first, fresh]);
  expect(read).toHaveBeenCalledTimes(2);
});

it('uses one clock, runs independent resources, and drops hidden work', async () => {
  vi.useFakeTimers();
  const queue = createRegistrationRefresh();
  const read = vi.fn(async () => {});
  queue.schedule('family', 500, read);
  queue.schedule('family', 200, read);
  queue.schedule('tickets', 300, read);
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(250);
  expect(read).toHaveBeenCalledOnce();
  queue.clear();
  expect(vi.getTimerCount()).toBe(0);
  expect(policy.delay(1)).toBe(10000);
  expect(policy.delay(6)).toBe(120000);
  expect(policy.delay(2, 180000)).toBe(180000);
});

it('honours the next deadline after a long read, without overlapping reads', async () => {
  vi.useFakeTimers();
  const queue = createRegistrationRefresh();
  let finish!: () => void;
  const next = vi.fn(async () => {});
  const first = queue.run('overseas', () => new Promise(resolve => { finish = resolve; }));
  queue.schedule('overseas', 5, next);
  await vi.advanceTimersByTimeAsync(100);
  expect(next).not.toHaveBeenCalled();
  finish();
  await first;
  await vi.advanceTimersByTimeAsync(0);
  expect(next).toHaveBeenCalledOnce();
});
