import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CallsWatcher } from './calls-watcher';
import { GreenApiError } from './errors';
import { CallRecord } from './types';

function rec(callId: string, state: CallRecord['state']): CallRecord {
  return {
    callId,
    state,
    direction: 'incoming',
    wid: '79001234567@c.us',
    leg: 'none',
    startedAt: 1765864800,
  };
}

function queue(snapshots: CallRecord[][]) {
  let index = 0;

  return vi.fn(async () => snapshots[Math.min(index++, snapshots.length - 1)]);
}

function record(watcher: CallsWatcher, types: ('added' | 'updated' | 'ended')[]) {
  const events: [string, string][] = [];
  for (const type of types) {
    watcher.addEventListener(type, (event) => {
      const detail = (event as CustomEvent).detail as { call?: CallRecord; callId?: string };
      events.push([type, detail.call?.callId ?? detail.callId ?? '']);
    });
  }

  return events;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('CallsWatcher', () => {
  it('reports a new call, its change and its end', async () => {
    const watcher = new CallsWatcher(
      queue([[rec('A', 'inc-call')], [rec('A', 'on-call')], []]),
      1000,
    );
    const events = record(watcher, ['added', 'updated', 'ended']);

    await vi.advanceTimersByTimeAsync(2100);

    expect(events).toEqual([
      ['added', 'A'],
      ['updated', 'A'],
      ['ended', 'A'],
    ]);
    expect(watcher.calls).toEqual([]);
  });

  it('says change only when the list changed', async () => {
    const watcher = new CallsWatcher(queue([[rec('A', 'on-call')], [rec('A', 'on-call')]]), 1000);
    const change = vi.fn();
    watcher.addEventListener('change', change);

    await vi.advanceTimersByTimeAsync(1100);

    expect(change).toHaveBeenCalledTimes(1);
  });

  it('does not ask again while the previous answer is on its way', async () => {
    const list = vi.fn(
      () => new Promise<CallRecord[]>((resolve) => setTimeout(() => resolve([]), 3000)),
    );
    new CallsWatcher(list, 1000);

    await vi.advanceTimersByTimeAsync(2500);

    expect(list).toHaveBeenCalledTimes(1);
  });

  it('stops on 403 and says so', async () => {
    const list = vi.fn(async (): Promise<CallRecord[]> => {
      throw new GreenApiError('callsState', 403, '');
    });
    const watcher = new CallsWatcher(list, 1000);
    const error = vi.fn();
    watcher.addEventListener('error', error);

    await vi.advanceTimersByTimeAsync(3000);

    expect(list).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0].detail.stopped).toBe(true);
    expect(watcher.running).toBe(false);
  });

  it('keeps polling after a 5xx', async () => {
    const list = vi
      .fn<() => Promise<CallRecord[]>>()
      .mockRejectedValueOnce(new GreenApiError('callsState', 503, ''))
      .mockResolvedValue([]);
    const watcher = new CallsWatcher(list, 1000);
    const error = vi.fn();
    watcher.addEventListener('error', error);

    await vi.advanceTimersByTimeAsync(1100);

    expect(list).toHaveBeenCalledTimes(2);
    expect(error.mock.calls[0][0].detail.stopped).toBe(false);
    expect(watcher.running).toBe(true);
  });

  it('stop ends the polling', async () => {
    const list = vi.fn(async (): Promise<CallRecord[]> => []);
    const watcher = new CallsWatcher(list, 1000);

    await vi.advanceTimersByTimeAsync(10);
    watcher.stop();
    await vi.advanceTimersByTimeAsync(5000);

    expect(list).toHaveBeenCalledTimes(1);
    expect(watcher.running).toBe(false);
  });
});
