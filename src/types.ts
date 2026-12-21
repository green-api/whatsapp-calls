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

export type CallLeg = 'none' | 'assistant' | 'operator';

export type CallDirection = 'incoming' | 'outgoing';

/** One call of the instance, as `callsState` lists it. */
export interface CallRecord {
  callId: string;
  state: Exclude<CallStateKind, 'idle'>;
  direction: CallDirection;
  wid: string;
  /** The peer's phone number when `wid` is a LID and the server could resolve it. */
  phone?: string;
  /** Who holds the call's sound: nobody, the voice assistant or an operator's browser. */
  leg: CallLeg;
  /** Unix seconds. */
  startedAt: number;
  /** Unix seconds; absent until the call is answered. */
  answeredAt?: number;
  video?: boolean;
  videoOrientation?: number;
  videoRequested?: boolean;
}

/** `callsState`: the instance state, and with several calls at once their list. */
export interface InstanceCallsState extends CallState {
  calls?: CallRecord[];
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
