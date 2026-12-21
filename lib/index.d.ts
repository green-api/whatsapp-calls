/**
 * Settings for the voice assistant on top of the instance settings. An empty or missing field
 * means "take it from the instance settings".
 */
export declare interface AssistantOverrides {
    apiKey?: string;
    provider?: string;
    baseUrl?: string;
    model?: string;
    voice?: string;
    prompt?: string;
    folderId?: string;
}

export declare type CallDirection = 'incoming' | 'outgoing';

export declare interface CallInfo {
    id: string;
    wid: string;
    name: string;
}

export declare type CallLeg = 'none' | 'assistant' | 'operator';

/** One call of the instance, as `callsState` lists it. */
export declare interface CallRecord {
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

export declare interface CallsConnection extends EventTarget {
    addEventListener<K extends keyof CallsConnectionEventMap>(type: K, listener: (this: CallsConnection, ev: CallsConnectionEventMap[K]) => void, options?: boolean | AddEventListenerOptions): void;
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
    removeEventListener<K extends keyof CallsConnectionEventMap>(type: K, listener: (this: CallsConnection, ev: CallsConnectionEventMap[K]) => void, options?: boolean | EventListenerOptions): void;
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

export declare class CallsConnection extends EventTarget {
    #private;
    constructor(rest: GreenApiRestClient, callId?: string);
    /** The call this connection is bound to; undefined for the instance's main call. */
    get callId(): string | undefined;
    get state(): CallState | null;
    /** Whether a WebRTC bridge is up right now (not merely an active call on the server). */
    get hasAudioBridge(): boolean;
    /** Whether our camera is being sent right now. */
    get cameraOn(): boolean;
    startAudioBridge(): Promise<void>;
    /**
     * Raises the WebRTC bridge for the current call; `video` sends the camera from the start,
     * `force` takes the call's sound from another operator.
     */
    startBridge(options?: {
        video?: boolean;
        force?: boolean;
    }): Promise<void>;
    /**
     * Turns our camera on or off in the running bridge, without renegotiating: the video
     * transceiver is always there, the camera only fills its sender. Off stops the camera, so
     * its light goes out. Telling the server is the caller's job (`startVideo` / `stopVideo`).
     */
    setCamera(on: boolean): Promise<void>;
    stopAudioBridge(): Promise<void>;
    close(): void;
}

export declare interface CallsConnectionEventMap {
    connect: CustomEvent<undefined>;
    /**
     * `permanent` means the server refused rather than the link dropping: calls are not in
     * the instance's plan, or they are switched off on the node. There will be no reconnect,
     * and this connection can no longer place calls — make a new one.
     */
    disconnect: CustomEvent<{
        reason: string;
        code?: number;
        permanent?: boolean;
    }>;
    state: CustomEvent<CallState>;
    'incoming-call': CustomEvent<CallInfo>;
    /**
     * `reason` says whose decision it was: `call-ended` — the server ended the call (the
     * peer, a timeout, another device); `connection-lost` — our own socket dropped.
     * `cause` is the server's word from the `idle` frame (see `CallState.reason`) when there
     * was one: `accepted_elsewhere`, `hangup`, `timeout`… It is absent on `connection-lost`.
     */
    'end-call': CustomEvent<{
        reason: 'call-ended' | 'connection-lost';
        cause?: string;
    }>;
    'local-stream-ready': CustomEvent<MediaStream>;
    'remote-stream-ready': CustomEvent<MediaStream>;
    /** The peer's video, when a video track arrives. Rotate it by `state.videoOrientation`. */
    'remote-video': CustomEvent<MediaStream>;
    /** The camera could not be opened; the call goes on with sound only. */
    'camera-unavailable': CustomEvent<{
        message: string;
    }>;
    error: CustomEvent<{
        message: string;
    }>;
    /**
     * Another operator holds this call's sound: our bridge is closed and the socket will not
     * reconnect. The call goes on with them. Take it back with a new connection and `force`.
     */
    taken: CustomEvent<{
        callId?: string;
    }>;
}

export declare interface CallState {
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

export declare type CallStateKind = 'idle' | 'inc-call' | 'out-call' | 'on-call';

export declare interface CallsWatcher {
    addEventListener<K extends keyof CallsWatcherEventMap>(type: K, listener: (event: CallsWatcherEventMap[K]) => void, options?: boolean | AddEventListenerOptions): void;
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
    removeEventListener<K extends keyof CallsWatcherEventMap>(type: K, listener: (event: CallsWatcherEventMap[K]) => void, options?: boolean | EventListenerOptions): void;
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

/**
 * Polls the instance's calls and says what changed. The next request goes out only after
 * the previous one has answered, so a slow server never piles requests up.
 */
export declare class CallsWatcher extends EventTarget {
    #private;
    constructor(list: () => Promise<CallRecord[]>, intervalMs: number);
    get calls(): CallRecord[];
    get running(): boolean;
    stop(): void;
}

export declare interface CallsWatcherEventMap {
    /** The list differs from the previous one; `calls` is the whole new list. */
    change: CustomEvent<{
        calls: CallRecord[];
    }>;
    added: CustomEvent<{
        call: CallRecord;
    }>;
    updated: CustomEvent<{
        call: CallRecord;
    }>;
    ended: CustomEvent<{
        callId: string;
    }>;
    /** A poll failed. `stopped` is true when it will not be retried: calls are not allowed (403). */
    error: CustomEvent<{
        error: unknown;
        stopped: boolean;
    }>;
}

export declare interface DialOptions {
    /** Place a video call. Needs video in the instance tariff (`enableVideo`). */
    video?: boolean;
}

/**
 * A refused REST call. `message` keeps the 1.0 wording (`<method> failed: <status> <text>`),
 * so code that read it goes on working; `reason` is what the server actually said.
 */
export declare class GreenApiError extends Error {
    readonly method: string;
    readonly status: number;
    readonly body: string;
    constructor(method: string, status: number, body: string);
    /** The `message` of the server's JSON answer, or the answer itself when it is not JSON. */
    get reason(): string;
}

declare class GreenApiRestClient {
    #private;
    constructor(options: {
        idInstance: string;
        apiTokenInstance: string;
        apiUrl: string;
    });
    buildUrl(method: string): string;
    buildWsUrl(method: string): string;
    get<T>(method: string): Promise<T>;
    post<T = void>(method: string, body?: unknown): Promise<T>;
}

export declare class GreenApiVoipClient {
    #private;
    constructor(options: GreenApiVoipClientOptions);
    getCallState(): Promise<InstanceCallsState>;
    /** The instance's calls right now; empty when it is idle. */
    listCalls(): Promise<CallRecord[]>;
    getIceServers(): Promise<RTCIceServer[]>;
    dial(target: string, options?: DialOptions): Promise<void>;
    accept(callId?: string): Promise<void>;
    reject(callId?: string): Promise<void>;
    hangUp(callId?: string): Promise<void>;
    /** Turns our camera on: the audio call becomes a video call. Put the camera into the bridge first (`CallsConnection.setCamera`). */
    startVideo(callId?: string): Promise<void>;
    /** Accepts the peer's switch to video. */
    acceptVideo(callId?: string): Promise<void>;
    /** Turns our camera off; the sound and the peer's video go on. */
    stopVideo(callId?: string): Promise<void>;
    /**
     * Hands the current call to the voice assistant. A ringing call is answered by the
     * assistant. Close the browser bridge first (`stopAudioBridge`): while the browser holds the
     * call's sound the server refuses with 409.
     */
    assistant(overrides?: AssistantOverrides & {
        callId?: string;
    }): Promise<{
        callId: string;
    }>;
    /** Polls `callsState` every `intervalMs` (1000 by default) and says which calls came, changed and ended. */
    watchCalls(options?: {
        intervalMs?: number;
    }): CallsWatcher;
    /** The calls socket: of the instance's main call, or of one call when `callId` is given. */
    connectCalls(options?: {
        callId?: string;
    }): CallsConnection;
}

export declare interface GreenApiVoipClientOptions {
    idInstance: string;
    apiTokenInstance: string;
    apiUrl: string;
}

/** `callsState`: the instance state, and with several calls at once their list. */
export declare interface InstanceCallsState extends CallState {
    calls?: CallRecord[];
}

export { }


declare global {
    var __WA_LOG_DEBUG: boolean | undefined;
}
