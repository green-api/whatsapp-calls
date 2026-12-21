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

export declare interface CallInfo {
    id: string;
    wid: string;
    name: string;
}

export declare interface CallsConnection extends EventTarget {
    addEventListener<K extends keyof CallsConnectionEventMap>(type: K, listener: (this: CallsConnection, ev: CallsConnectionEventMap[K]) => void, options?: boolean | AddEventListenerOptions): void;
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
    removeEventListener<K extends keyof CallsConnectionEventMap>(type: K, listener: (this: CallsConnection, ev: CallsConnectionEventMap[K]) => void, options?: boolean | EventListenerOptions): void;
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

export declare class CallsConnection extends EventTarget {
    #private;
    constructor(rest: GreenApiRestClient);
    get state(): CallState | null;
    /** Whether a WebRTC bridge is up right now (not merely an active call on the server). */
    get hasAudioBridge(): boolean;
    /** Whether our camera is being sent right now. */
    get cameraOn(): boolean;
    startAudioBridge(): Promise<void>;
    /** Raises the WebRTC bridge for the current call; `video` sends the camera from the start. */
    startBridge(options?: {
        video?: boolean;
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
    getCallState(): Promise<CallState>;
    getIceServers(): Promise<RTCIceServer[]>;
    dial(target: string, options?: DialOptions): Promise<void>;
    accept(): Promise<void>;
    reject(): Promise<void>;
    hangUp(): Promise<void>;
    /** Turns our camera on: the audio call becomes a video call. Put the camera into the bridge first (`CallsConnection.setCamera`). */
    startVideo(): Promise<void>;
    /** Accepts the peer's switch to video. */
    acceptVideo(): Promise<void>;
    /** Turns our camera off; the sound and the peer's video go on. */
    stopVideo(): Promise<void>;
    /**
     * Hands the current call to the voice assistant. A ringing call is answered by the
     * assistant. Close the browser bridge first (`stopAudioBridge`): while the browser holds the
     * call's sound the server refuses with 409.
     */
    assistant(overrides?: AssistantOverrides): Promise<{
        callId: string;
    }>;
    connectCalls(): CallsConnection;
}

export declare interface GreenApiVoipClientOptions {
    idInstance: string;
    apiTokenInstance: string;
    apiUrl: string;
}

export { }


declare global {
    var __WA_LOG_DEBUG: boolean | undefined;
}
