import { ReconnectingSocket } from './reconnecting-socket';
import { GreenApiRestClient } from './rest-client';
import { CallInfo, CallState, CallStateKind } from './types';

const LEG_TAKEN_CLOSE_CODE = 4409;
const LEG_TAKEN_MESSAGES: ReadonlySet<string> = new Set([
  'call is held by another operator',
  'call is taken by another operator',
]);

const OPEN_TIMEOUT_MS = 10_000;

const CALL_STATE_KINDS: ReadonlySet<CallStateKind> = new Set(['inc-call', 'out-call', 'on-call']);

function isCallState(kind: CallStateKind): boolean {
  return CALL_STATE_KINDS.has(kind);
}

export interface CallsConnectionEventMap {
  connect: CustomEvent<undefined>;
  /**
   * `permanent` means the server refused rather than the link dropping: calls are not in
   * the instance's plan, or they are switched off on the node. There will be no reconnect,
   * and this connection can no longer place calls — make a new one.
   */
  disconnect: CustomEvent<{ reason: string; code?: number; permanent?: boolean }>;
  state: CustomEvent<CallState>;
  'incoming-call': CustomEvent<CallInfo>;
  /**
   * `reason` says whose decision it was: `call-ended` — the server ended the call (the
   * peer, a timeout, another device); `connection-lost` — our own socket dropped.
   * `cause` is the server's word from the `idle` frame (see `CallState.reason`) when there
   * was one: `accepted_elsewhere`, `hangup`, `timeout`… It is absent on `connection-lost`.
   */
  'end-call': CustomEvent<{ reason: 'call-ended' | 'connection-lost'; cause?: string }>;
  'local-stream-ready': CustomEvent<MediaStream>;
  'remote-stream-ready': CustomEvent<MediaStream>;
  /** The peer's video, when a video track arrives. Rotate it by `state.videoOrientation`. */
  'remote-video': CustomEvent<MediaStream>;
  /** The camera could not be opened; the call goes on with sound only. */
  'camera-unavailable': CustomEvent<{ message: string }>;
  error: CustomEvent<{ message: string }>;
  /**
   * Another operator holds this call's sound: our bridge is closed and the socket will not
   * reconnect. The call goes on with them. Take it back with a new connection and `force`.
   */
  taken: CustomEvent<{ callId?: string }>;
}

export interface CallsConnection extends EventTarget {
  addEventListener<K extends keyof CallsConnectionEventMap>(
    type: K,
    listener: (this: CallsConnection, ev: CallsConnectionEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener<K extends keyof CallsConnectionEventMap>(
    type: K,
    listener: (this: CallsConnection, ev: CallsConnectionEventMap[K]) => void,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void;
}

type RtcMessage =
  | { type: 'state'; state: CallState }
  | { type: 'answer'; answer: RTCSessionDescriptionInit }
  | { type: 'ice-candidate'; candidate: RTCIceCandidateInit }
  | { type: 'error'; message: string };

export class CallsConnection extends EventTarget {
  readonly #rest: GreenApiRestClient;
  readonly #socket: ReconnectingSocket;
  #state: CallState | null = null;
  #peerConnection: RTCPeerConnection | null = null;
  #localStream: MediaStream | null = null;
  /** Always offered, so the camera can come and go without a new offer. */
  #videoTransceiver: RTCRtpTransceiver | null = null;
  /** The camera was on: a bridge raised again after a reconnect brings it back. */
  #wantCamera = false;
  #pendingRemoteCandidates: RTCIceCandidateInit[] = [];
  #remoteDescriptionSet = false;
  #pendingBridge: { resolve: () => void; reject: (error: Error) => void } | null = null;
  // The bridge was up when the socket dropped: on reconnect, if the call is still running
  // on the server, WebRTC has to be re-established by us.
  #resumePending = false;
  /** The error frame has already told the listener why the server is closing the socket. */
  #refusalReported = false;

  /** The leg went to another operator; said once, after that the connection is done. */
  #taken = false;
  readonly #callId: string | undefined;

  public constructor(rest: GreenApiRestClient, callId?: string) {
    super();
    this.#rest = rest;
    this.#callId = callId;
    const url = rest.buildWsUrl('callsRtc');
    this.#socket = new ReconnectingSocket(
      callId === undefined ? url : `${url}?callId=${encodeURIComponent(callId)}`,
    );
    this.#socket.addEventListener('connect', () => this.dispatchEvent(new CustomEvent('connect')));
    this.#socket.addEventListener('disconnect', (event) =>
      this.#onSocketDisconnect(event.detail.reason, event.detail.code, event.detail.permanent),
    );
    this.#socket.addEventListener(
      'message',
      (event) => void this.#onMessage(event.detail as RtcMessage),
    );
  }

  /** The call this connection is bound to; undefined for the instance's main call. */
  public get callId(): string | undefined {
    return this.#callId;
  }

  public get state(): CallState | null {
    return this.#state;
  }

  /** Whether a WebRTC bridge is up right now (not merely an active call on the server). */
  public get hasAudioBridge(): boolean {
    return this.#peerConnection !== null;
  }

  /** Whether our camera is being sent right now. */
  public get cameraOn(): boolean {
    return Boolean(this.#videoTransceiver?.sender.track);
  }

  public startAudioBridge(): Promise<void> {
    return this.startBridge();
  }

  /**
   * Raises the WebRTC bridge for the current call; `video` sends the camera from the start,
   * `force` takes the call's sound from another operator.
   */
  public startBridge(options: { video?: boolean; force?: boolean } = {}): Promise<void> {
    if (this.#peerConnection || this.#pendingBridge) {
      return Promise.reject(new Error('Audio bridge already starting or active'));
    }
    return new Promise<void>((resolve, reject) => {
      this.#pendingBridge = { resolve, reject };
      this.#startBridgeInternal(Boolean(options.video), Boolean(options.force)).catch(
        (error: unknown) => {
          if (!this.#pendingBridge) return;
          this.#pendingBridge = null;
          this.#teardownBridge(false);
          reject(error instanceof Error ? error : new Error(String(error)));
        },
      );
    });
  }

  /**
   * Turns our camera on or off in the running bridge, without renegotiating: the video
   * transceiver is always there, the camera only fills its sender. Off stops the camera, so
   * its light goes out. Telling the server is the caller's job (`startVideo` / `stopVideo`).
   */
  public async setCamera(on: boolean): Promise<void> {
    const sender = this.#videoTransceiver?.sender;
    if (!sender || !this.#localStream) {
      throw new Error('No bridge to put the camera on');
    }
    this.#wantCamera = on;
    const current = this.#localStream.getVideoTracks()[0];
    if (!on) {
      await sender.replaceTrack(null);
      if (current) {
        current.stop();
        this.#localStream.removeTrack(current);
      }
      return;
    }
    if (current) {
      await sender.replaceTrack(current);
      return;
    }
    const camera = (await navigator.mediaDevices.getUserMedia({ video: true })).getVideoTracks()[0];
    this.#localStream.addTrack(camera);
    await sender.replaceTrack(camera);
    this.dispatchEvent(new CustomEvent('local-stream-ready', { detail: this.#localStream }));
  }

  public async stopAudioBridge(): Promise<void> {
    this.#resumePending = false;
    this.#teardownBridge(true);
  }

  public close(): void {
    this.#resumePending = false;
    const pending = this.#pendingBridge;
    this.#pendingBridge = null;
    this.#teardownBridge(false);
    pending?.reject(new Error('Connection closed'));
    this.#socket.close();
  }

  async #startBridgeInternal(video: boolean, force = false): Promise<void> {
    const localStream = await this.#openMedia(video);
    this.#localStream = localStream;
    this.dispatchEvent(new CustomEvent('local-stream-ready', { detail: localStream }));

    const iceServers = await this.#rest.get<RTCIceServer[]>('callsGetIceServers');
    const pc = new RTCPeerConnection({ iceServers });
    this.#peerConnection = pc;
    this.#remoteDescriptionSet = false;
    this.#pendingRemoteCandidates = [];

    for (const track of localStream.getAudioTracks()) {
      pc.addTrack(track, localStream);
    }
    // The video transceiver is always offered, so the camera can be switched on later without
    // a new offer; without a camera its sender is simply empty.
    const camera = localStream.getVideoTracks()[0];
    this.#videoTransceiver = pc.addTransceiver(camera ?? 'video', {
      direction: 'sendrecv',
      streams: [localStream],
    });
    preferH264(this.#videoTransceiver);
    this.#wantCamera = Boolean(camera);
    pc.addEventListener('icecandidate', (event) => {
      if (event.candidate) {
        this.#socket.send({ type: 'ice-candidate', candidate: event.candidate.toJSON() });
      }
    });
    pc.addEventListener('track', (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      if (event.track.kind === 'video') {
        this.dispatchEvent(new CustomEvent('remote-video', { detail: stream }));
        return;
      }
      this.dispatchEvent(new CustomEvent('remote-stream-ready', { detail: stream }));
    });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.#whenOpen();
    this.#socket.send(force ? { type: 'offer', offer, force: true } : { type: 'offer', offer });
  }

  /** Microphone, plus the camera when asked; a refused camera leaves the call with sound. */
  async #openMedia(video: boolean): Promise<MediaStream> {
    if (!video) return navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    } catch (error) {
      this.dispatchEvent(
        new CustomEvent('camera-unavailable', {
          detail: { message: error instanceof Error ? error.message : String(error) },
        }),
      );
      return navigator.mediaDevices.getUserMedia({ audio: true });
    }
  }

  #teardownBridge(notifyServer: boolean): void {
    if (notifyServer && this.#peerConnection) {
      this.#socket.send({ type: 'stop' });
    }
    this.#peerConnection?.close();
    this.#peerConnection = null;
    this.#videoTransceiver = null;
    this.#localStream?.getTracks().forEach((track) => track.stop());
    this.#localStream = null;
    this.#pendingRemoteCandidates = [];
    this.#remoteDescriptionSet = false;
  }

  async #onMessage(message: RtcMessage): Promise<void> {
    switch (message.type) {
      case 'state':
        this.#onState(message.state);
        return;
      case 'answer': {
        if (!this.#peerConnection) return;
        await this.#peerConnection.setRemoteDescription(message.answer);
        this.#remoteDescriptionSet = true;
        for (const candidate of this.#pendingRemoteCandidates) {
          await this.#peerConnection.addIceCandidate(candidate);
        }
        this.#pendingRemoteCandidates = [];
        this.#pendingBridge?.resolve();
        this.#pendingBridge = null;
        return;
      }
      case 'ice-candidate':
        if (this.#remoteDescriptionSet) {
          await this.#peerConnection?.addIceCandidate(message.candidate);
        } else {
          this.#pendingRemoteCandidates.push(message.candidate);
        }
        return;
      case 'error': {
        if (LEG_TAKEN_MESSAGES.has(message.message)) {
          // A call socket is done once its leg is gone; the main socket carries the
          // instance's state and stays, only its bridge is dead.
          if (this.#callId !== undefined) {
            this.#onTaken(message.message);
            return;
          }
          if (!this.#pendingBridge) this.#teardownBridge(false);
        }
        if (this.#pendingBridge) {
          const pending = this.#pendingBridge;
          this.#pendingBridge = null;
          this.#teardownBridge(false);
          pending.reject(new Error(message.message));
          return;
        }
        this.#refusalReported = true;
        this.dispatchEvent(new CustomEvent('error', { detail: { message: message.message } }));
        return;
      }
    }
  }

  #onState(state: CallState): void {
    const prevKind = this.#state?.state;
    this.#state = state;
    this.dispatchEvent(new CustomEvent('state', { detail: state }));

    if (state.state === 'inc-call' && prevKind !== 'inc-call' && state.info) {
      this.dispatchEvent(new CustomEvent('incoming-call', { detail: state.info }));
      return;
    }

    if (prevKind && isCallState(prevKind) && !isCallState(state.state)) {
      this.#resumePending = false;
      this.#wantCamera = false;
      this.#teardownBridge(true);
      this.dispatchEvent(
        new CustomEvent('end-call', {
          detail: state.reason
            ? { reason: 'call-ended', cause: state.reason }
            : { reason: 'call-ended' },
        }),
      );
      return;
    }

    // The socket came back and the call is still running on the server: the bridge died
    // with the old socket (see #onSocketDisconnect), so WebRTC is raised again from the
    // same side as the original dial/accept.
    if (
      this.#resumePending &&
      isCallState(state.state) &&
      !this.#peerConnection &&
      !this.#pendingBridge
    ) {
      this.#resumePending = false;
      void this.#resumeAudioBridge();
    }
  }

  async #resumeAudioBridge(): Promise<void> {
    try {
      await this.startBridge({ video: this.#wantCamera });
    } catch (error) {
      this.dispatchEvent(
        new CustomEvent('error', {
          detail: { message: error instanceof Error ? error.message : String(error) },
        }),
      );
    }
  }

  /** A fresh socket may still be opening when the offer is ready. */
  #whenOpen(): Promise<void> {
    if (this.#socket.open) return Promise.resolve();

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#socket.removeEventListener('connect', onConnect);
        reject(new Error('The calls socket did not open'));
      }, OPEN_TIMEOUT_MS);
      const onConnect = () => {
        clearTimeout(timer);
        resolve();
      };
      this.#socket.addEventListener('connect', onConnect, { once: true });
    });
  }

  #onTaken(message: string): void {
    if (this.#taken) return;
    this.#taken = true;
    this.#resumePending = false;
    this.#wantCamera = false;
    const pending = this.#pendingBridge;
    this.#pendingBridge = null;
    this.#teardownBridge(false);
    this.#state = null;
    this.#socket.close();
    this.dispatchEvent(new CustomEvent('taken', { detail: { callId: this.#callId } }));
    pending?.reject(new Error(message));
  }

  #onSocketDisconnect(reason: string, code?: number, permanent?: boolean): void {
    if (code === LEG_TAKEN_CLOSE_CODE) {
      this.#onTaken(reason || 'call is taken by another operator');
      return;
    }
    const prevKind = this.#state?.state;
    if (prevKind && isCallState(prevKind)) {
      // The old bridge is dead along with the socket anyway (the server tears the agent's
      // RTC down as soon as callsRtc drops), so close it locally. If the bridge really was
      // up, wait for the reconnect and re-establish it instead of calling the call over.
      this.#resumePending = this.#peerConnection !== null;
      if (this.#pendingBridge) {
        // An unfinished offer/answer over a dead socket will never be answered.
        const pending = this.#pendingBridge;
        this.#pendingBridge = null;
        pending.reject(new Error('Socket disconnected during negotiation'));
      }
      this.#teardownBridge(false);
      // Waiting for a reconnect only makes sense if one is coming; after a refusal it is not.
      if (permanent) {
        this.#resumePending = false;
      }
      if (!this.#resumePending) {
        this.#state = null;
        this.dispatchEvent(new CustomEvent('end-call', { detail: { reason: 'connection-lost' } }));
      }
    } else {
      this.#state = null;
    }

    if (permanent && !this.#refusalReported) {
      // The reason for a refusal arrives as an error frame, but the socket may close before
      // that frame lands: then the close code carries it, or the listener would be left with
      // a silent drop.
      this.dispatchEvent(new CustomEvent('error', { detail: { message: reason } }));
    }
    this.#refusalReported = false;

    this.dispatchEvent(new CustomEvent('disconnect', { detail: { reason, code, permanent } }));
  }
}

/** H.264 first: the server relays it to WhatsApp without transcoding. */
function preferH264(transceiver: RTCRtpTransceiver): void {
  const codecs =
    typeof RTCRtpReceiver !== 'undefined'
      ? RTCRtpReceiver.getCapabilities?.('video')?.codecs
      : undefined;
  if (!codecs || !transceiver.setCodecPreferences) return;
  const h264 = codecs.filter((codec) => codec.mimeType.toLowerCase() === 'video/h264');
  if (h264.length) {
    transceiver.setCodecPreferences([...h264, ...codecs.filter((codec) => !h264.includes(codec))]);
  }
}
