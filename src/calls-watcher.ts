import { GreenApiError } from './errors';
import { CallRecord } from './types';

export interface CallsWatcherEventMap {
  /** The list differs from the previous one; `calls` is the whole new list. */
  change: CustomEvent<{ calls: CallRecord[] }>;
  added: CustomEvent<{ call: CallRecord }>;
  updated: CustomEvent<{ call: CallRecord }>;
  ended: CustomEvent<{ callId: string }>;
  /** A poll failed. `stopped` is true when it will not be retried: calls are not allowed (403). */
  error: CustomEvent<{ error: unknown; stopped: boolean }>;
}

export interface CallsWatcher {
  addEventListener<K extends keyof CallsWatcherEventMap>(
    type: K,
    listener: (event: CallsWatcherEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener<K extends keyof CallsWatcherEventMap>(
    type: K,
    listener: (event: CallsWatcherEventMap[K]) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void;
}

/**
 * Polls the instance's calls and says what changed. The next request goes out only after
 * the previous one has answered, so a slow server never piles requests up.
 */
export class CallsWatcher extends EventTarget {
  readonly #list: () => Promise<CallRecord[]>;
  readonly #intervalMs: number;
  #calls: CallRecord[] = [];
  #running = true;
  #timer: ReturnType<typeof setTimeout> | null = null;

  public constructor(list: () => Promise<CallRecord[]>, intervalMs: number) {
    super();
    this.#list = list;
    this.#intervalMs = intervalMs;
    void this.#poll();
  }

  public get calls(): CallRecord[] {
    return this.#calls;
  }

  public get running(): boolean {
    return this.#running;
  }

  public stop(): void {
    this.#running = false;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }

  async #poll(): Promise<void> {
    try {
      const calls = await this.#list();
      if (!this.#running) return;
      this.#apply(calls);
    } catch (error) {
      if (!this.#running) return;
      const stopped = error instanceof GreenApiError && error.status === 403;
      if (stopped) this.stop();
      this.dispatchEvent(new CustomEvent('error', { detail: { error, stopped } }));
      if (stopped) return;
    }
    this.#timer = setTimeout(() => void this.#poll(), this.#intervalMs);
  }

  #apply(calls: CallRecord[]): void {
    const before = new Map(this.#calls.map((call) => [call.callId, JSON.stringify(call)]));
    const now = new Set(calls.map((call) => call.callId));
    let changed = before.size !== calls.length;
    this.#calls = calls;

    for (const call of calls) {
      const previous = before.get(call.callId);
      if (previous === undefined) {
        changed = true;
        this.dispatchEvent(new CustomEvent('added', { detail: { call } }));
      } else if (previous !== JSON.stringify(call)) {
        changed = true;
        this.dispatchEvent(new CustomEvent('updated', { detail: { call } }));
      }
    }
    for (const callId of before.keys()) {
      if (!now.has(callId)) {
        changed = true;
        this.dispatchEvent(new CustomEvent('ended', { detail: { callId } }));
      }
    }
    if (changed) this.dispatchEvent(new CustomEvent('change', { detail: { calls } }));
  }
}
