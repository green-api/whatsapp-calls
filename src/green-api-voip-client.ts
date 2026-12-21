import { CallsConnection } from './calls-connection';
import { GreenApiRestClient } from './rest-client';
import { AssistantOverrides, CallState, DialOptions, GreenApiVoipClientOptions } from './types';

function dialTargetToChatId(target: string): string {
  return target.includes('@') ? target : `${target}@c.us`;
}

export class GreenApiVoipClient {
  readonly #rest: GreenApiRestClient;

  public constructor(options: GreenApiVoipClientOptions) {
    this.#rest = new GreenApiRestClient(options);
  }

  public getCallState(): Promise<CallState> {
    return this.#rest.get('callsState');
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

  public async accept(): Promise<void> {
    await this.#rest.post('callsAccept');
  }

  public async reject(): Promise<void> {
    await this.#rest.post('callsReject');
  }

  public async hangUp(): Promise<void> {
    await this.#rest.post('callsHangUp');
  }

  /** Turns our camera on: the audio call becomes a video call. Put the camera into the bridge first (`CallsConnection.setCamera`). */
  public async startVideo(): Promise<void> {
    await this.#rest.post('callsVideo', { action: 'start' });
  }

  /** Accepts the peer's switch to video. */
  public async acceptVideo(): Promise<void> {
    await this.#rest.post('callsVideo', { action: 'accept' });
  }

  /** Turns our camera off; the sound and the peer's video go on. */
  public async stopVideo(): Promise<void> {
    await this.#rest.post('callsVideo', { action: 'stop' });
  }

  /**
   * Hands the current call to the voice assistant. A ringing call is answered by the
   * assistant. Close the browser bridge first (`stopAudioBridge`): while the browser holds the
   * call's sound the server refuses with 409.
   */
  public assistant(overrides: AssistantOverrides = {}): Promise<{ callId: string }> {
    const body = Object.fromEntries(
      Object.entries(overrides).filter(([, value]) => typeof value === 'string' && value !== ''),
    );

    return this.#rest.post<{ callId: string }>('callsAssistant', body);
  }

  public connectCalls(): CallsConnection {
    return new CallsConnection(this.#rest);
  }
}
