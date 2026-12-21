import { CallsConnection } from './calls-connection';
import { CallsWatcher } from './calls-watcher';
import { GreenApiRestClient } from './rest-client';
import {
  AssistantOverrides,
  CallRecord,
  DialOptions,
  GreenApiVoipClientOptions,
  InstanceCallsState,
} from './types';

function withCallId<T extends object>(body: T, callId?: string): T | (T & { callId: string }) {
  return callId === undefined ? body : { ...body, callId };
}

function dialTargetToChatId(target: string): string {
  return target.includes('@') ? target : `${target}@c.us`;
}

export class GreenApiVoipClient {
  readonly #rest: GreenApiRestClient;

  public constructor(options: GreenApiVoipClientOptions) {
    this.#rest = new GreenApiRestClient(options);
  }

  public getCallState(): Promise<InstanceCallsState> {
    return this.#rest.get('callsState');
  }

  /** The instance's calls right now; empty when it is idle. */
  public async listCalls(): Promise<CallRecord[]> {
    const state = await this.getCallState();

    return state.calls ?? [];
  }

  public getIceServers(): Promise<RTCIceServer[]> {
    return this.#rest.get('callsGetIceServers');
  }

  public async dial(target: string, options: DialOptions = {}): Promise<void> {
    await this.#rest.post('callsDial', {
      chatId: dialTargetToChatId(target),
      ...(options.video ? { video: true } : {}),
    });
  }

  public async accept(callId?: string): Promise<void> {
    await this.#rest.post('callsAccept', callId === undefined ? undefined : { callId });
  }

  public async reject(callId?: string): Promise<void> {
    await this.#rest.post('callsReject', callId === undefined ? undefined : { callId });
  }

  public async hangUp(callId?: string): Promise<void> {
    await this.#rest.post('callsHangUp', callId === undefined ? undefined : { callId });
  }

  /** Turns our camera on: the audio call becomes a video call. Put the camera into the bridge first (`CallsConnection.setCamera`). */
  public async startVideo(callId?: string): Promise<void> {
    await this.#rest.post('callsVideo', withCallId({ action: 'start' }, callId));
  }

  /** Accepts the peer's switch to video. */
  public async acceptVideo(callId?: string): Promise<void> {
    await this.#rest.post('callsVideo', withCallId({ action: 'accept' }, callId));
  }

  /** Turns our camera off; the sound and the peer's video go on. */
  public async stopVideo(callId?: string): Promise<void> {
    await this.#rest.post('callsVideo', withCallId({ action: 'stop' }, callId));
  }

  /**
   * Hands the current call to the voice assistant. A ringing call is answered by the
   * assistant. Close the browser bridge first (`stopAudioBridge`): while the browser holds the
   * call's sound the server refuses with 409.
   */
  public assistant(
    overrides: AssistantOverrides & { callId?: string } = {},
  ): Promise<{ callId: string }> {
    const body = Object.fromEntries(
      Object.entries(overrides).filter(([, value]) => typeof value === 'string' && value !== ''),
    );

    return this.#rest.post<{ callId: string }>('callsAssistant', body);
  }

  /** Polls `callsState` every `intervalMs` (1000 by default) and says which calls came, changed and ended. */
  public watchCalls(options: { intervalMs?: number } = {}): CallsWatcher {
    return new CallsWatcher(() => this.listCalls(), options.intervalMs ?? 1000);
  }

  /** The calls socket: of the instance's main call, or of one call when `callId` is given. */
  public connectCalls(options: { callId?: string } = {}): CallsConnection {
    return new CallsConnection(this.#rest, options.callId);
  }
}
