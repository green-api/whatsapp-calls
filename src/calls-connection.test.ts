import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GreenApiVoipClient } from './green-api-voip-client';

class FakeTrack {
  public enabled = true;
  public readyState = 'live';
  public constructor(public readonly kind: 'audio' | 'video') {}
  public stop() {
    this.readyState = 'ended';
  }
}

class FakeStream {
  public constructor(public tracks: FakeTrack[]) {}
  public getTracks() {
    return this.tracks;
  }
  public getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  public getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  public addTrack(t: FakeTrack) {
    this.tracks.push(t);
  }
  public removeTrack(t: FakeTrack) {
    this.tracks = this.tracks.filter((x) => x !== t);
  }
}

class FakeSender {
  public constructor(public track: FakeTrack | null) {}
  public replaceTrack = vi.fn(async (t: FakeTrack | null) => {
    this.track = t;
  });
}

interface FakeTransceiver {
  kind: string;
  direction: string;
  sender: FakeSender;
}

class FakePeer extends EventTarget {
  public static last: FakePeer;
  public transceivers: FakeTransceiver[] = [];
  public tracks: FakeTrack[] = [];
  public offers = 0;
  public constructor() {
    super();
    FakePeer.last = this;
  }
  public addTrack(t: FakeTrack) {
    this.tracks.push(t);
  }
  public addTransceiver(trackOrKind: FakeTrack | string, init: { direction: string }) {
    const track = typeof trackOrKind === 'string' ? null : trackOrKind;
    const transceiver = {
      kind: track ? track.kind : (trackOrKind as string),
      direction: init.direction,
      sender: new FakeSender(track),
    };
    this.transceivers.push(transceiver);
    return transceiver;
  }
  public async createOffer() {
    this.offers += 1;
    return { type: 'offer', sdp: 'v=0' };
  }
  public async setLocalDescription() {}
  public async setRemoteDescription() {}
  public async addIceCandidate() {}
  public close() {}
}

class FakeSocket extends EventTarget {
  public static OPEN = 1;
  public static last: FakeSocket;
  public readyState = 0;
  public sent: { type: string }[] = [];
  public constructor(public url: string) {
    super();
    FakeSocket.last = this;
    queueMicrotask(() => this.open());
  }
  public open() {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  public send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  public receive(frame: unknown) {
    this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(frame) }));
  }
  public close() {
    this.readyState = 3;
  }
}

const OPTIONS = { idInstance: '1101', apiTokenInstance: 't', apiUrl: 'https://api.test' };
const TALKING = { type: 'state', state: { state: 'on-call', info: { id: 'C', wid: 'w', name: '' } } };

let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getUserMedia = vi.fn(
    async (c: { audio?: boolean; video?: boolean }) =>
      new FakeStream([...(c.audio ? [new FakeTrack('audio')] : []), ...(c.video ? [new FakeTrack('video')] : [])]),
  );
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('RTCPeerConnection', FakePeer);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200 })));
});

afterEach(() => vi.unstubAllGlobals());

const tick = () => new Promise((r) => setTimeout(r, 0));
const offered = () => FakeSocket.last.sent.some((f) => f.type === 'offer');

async function answerOffer(socket = FakeSocket.last) {
  await vi.waitFor(() => expect(socket.sent.some((f) => f.type === 'offer')).toBe(true));
  socket.receive({ type: 'answer', answer: { type: 'answer', sdp: 'v=0' } });
}

async function connect() {
  const connection = new GreenApiVoipClient(OPTIONS).connectCalls();
  await tick();
  FakeSocket.last.receive(TALKING);

  return connection;
}

async function bridge(options?: { video?: boolean }) {
  const connection = await connect();
  const up = connection.startBridge(options);
  await answerOffer();
  await up;

  return connection;
}

const videoTransceiver = () => FakePeer.last.transceivers.find((t) => t.kind === 'video')!;

describe('CallsConnection video', () => {
  it('always offers a send-and-receive video transceiver, empty on an audio bridge', async () => {
    await bridge();

    expect(videoTransceiver()).toMatchObject({ direction: 'sendrecv' });
    expect(videoTransceiver().sender.track).toBeNull();
  });

  it('keeps startAudioBridge as an audio bridge', async () => {
    const connection = await connect();
    const up = connection.startAudioBridge();
    await answerOffer();
    await up;

    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(connection.cameraOn).toBe(false);
  });

  it('puts the camera on the video transceiver when the bridge starts with video', async () => {
    const connection = await bridge({ video: true });

    expect(videoTransceiver().sender.track?.kind).toBe('video');
    expect(connection.cameraOn).toBe(true);
  });

  it('turns the camera on mid-call without a new offer', async () => {
    const connection = await bridge();

    await connection.setCamera(true);

    expect(videoTransceiver().sender.replaceTrack).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video' }));
    expect(FakePeer.last.offers).toBe(1);
    expect(connection.cameraOn).toBe(true);
  });

  it('stops the camera track when the camera goes off', async () => {
    const connection = await bridge({ video: true });
    const camera = videoTransceiver().sender.track!;

    await connection.setCamera(false);

    expect(videoTransceiver().sender.track).toBeNull();
    expect(camera.readyState).toBe('ended');
    expect(connection.cameraOn).toBe(false);
  });

  it('goes on with sound when the camera is refused, and says so', async () => {
    getUserMedia.mockImplementation(async (c: { video?: boolean }) => {
      if (c.video) throw new Error('Permission denied');
      return new FakeStream([new FakeTrack('audio')]);
    });
    const connection = await connect();
    const refusals: string[] = [];
    connection.addEventListener('camera-unavailable', (e) => refusals.push(e.detail.message));

    const up = connection.startBridge({ video: true });
    await answerOffer();
    await up;

    expect(refusals).toEqual(['Permission denied']);
    expect(FakePeer.last.tracks.map((t) => t.kind)).toEqual(['audio']);
    expect(connection.cameraOn).toBe(false);
  });

  it('hands the peer video out as remote-video, and the sound as before', async () => {
    const connection = await bridge();
    const videos: unknown[] = [];
    const sounds: unknown[] = [];
    connection.addEventListener('remote-video', (e) => videos.push(e.detail));
    connection.addEventListener('remote-stream-ready', (e) => sounds.push(e.detail));
    const video = new FakeStream([new FakeTrack('video')]);
    const sound = new FakeStream([new FakeTrack('audio')]);

    FakePeer.last.dispatchEvent(Object.assign(new Event('track'), { track: new FakeTrack('video'), streams: [video] }));
    FakePeer.last.dispatchEvent(Object.assign(new Event('track'), { track: new FakeTrack('audio'), streams: [sound] }));

    expect(videos).toEqual([video]);
    expect(sounds).toEqual([sound]);
  });

  it('brings the camera back with the bridge after the socket reconnects', async () => {
    const connection = await bridge({ video: true });
    const firstPeer = FakePeer.last;
    const old = FakeSocket.last;

    old.readyState = 3;
    old.dispatchEvent(Object.assign(new Event('close'), { code: 1006, reason: '' }));
    await vi.waitFor(() => expect(FakeSocket.last !== old && FakeSocket.last.readyState === 1).toBe(true), {
      timeout: 3000,
    });
    FakeSocket.last.receive(TALKING);
    await vi.waitFor(() => expect(FakePeer.last).not.toBe(firstPeer));
    await answerOffer();

    await vi.waitFor(() => expect(videoTransceiver().sender.track?.kind).toBe('video'));
    expect(connection.cameraOn).toBe(true);
    expect(offered()).toBe(true);
  });
});
