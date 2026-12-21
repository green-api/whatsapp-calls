export type CallStateKind = 'idle' | 'inc-call' | 'out-call' | 'on-call';

export interface CallInfo {
  id: string;
  wid: string;
  name: string;
}

export interface CallState {
  state: CallStateKind;
  info?: CallInfo;
  /**
   * Why the call ended. Present only on the frame that moves the call to `idle`, and
   * only when the server named a reason. The server's own word, verbatim: `hangup`,
   * `timeout`, `accepted_elsewhere` (answered on another device of the same account),
   * `rejected_elsewhere`, `no-media`, `connect-timeout`, `instance-gone`,
   * `rejected:<reason>`… The vocabulary is open-ended, so show a word you do not
   * recognise as it came.
   */
  reason?: string;
  /** The call carries video right now. Absent on audio calls, exactly as in 1.0. */
  video?: boolean;
  /** Counterclockwise quarter turns (0..3) that put the peer's video upright; set with `video`. */
  videoOrientation?: number;
  /**
   * The peer asked to switch the call to video and waits for an answer: put the camera into
   * the bridge and call `acceptVideo()`. The peer sends no video meanwhile, so `video` stays
   * unset. Absent when nobody asks.
   */
  videoRequested?: boolean;
}

export interface GreenApiVoipClientOptions {
  idInstance: string;
  apiTokenInstance: string;
  apiUrl: string;
}

export interface DialOptions {
  /** Place a video call. Needs video in the instance tariff (`enableVideo`). */
  video?: boolean;
}

/**
 * Settings for the voice assistant on top of the instance settings. An empty or missing field
 * means "take it from the instance settings".
 */
export interface AssistantOverrides {
  apiKey?: string;
  provider?: string;
  baseUrl?: string;
  model?: string;
  voice?: string;
  prompt?: string;
  folderId?: string;
}
