import { CallsConnection, CallsWatcher, GreenApiError } from '@green-api/whatsapp-calls';

import { loadAssistantSettings } from 'common/assistant-settings';
import { describeError } from 'common/errors';
import { AppDispatch, store } from 'store';
import { clearTaken, markTaken, setCalls, setMyCall, setPollError } from 'store/slices/desk-slice';
import { getClient } from 'voip';

/**
 * The call center: the list of the instance's calls and the one call this tab talks on.
 *
 * Kept outside the components for the same reason as `voip/index.ts`: a re-render must
 * never open a second socket or a second poll.
 */
const ASSISTANT_ATTEMPTS = 5;

let watcher: CallsWatcher | null = null;
let connection: CallsConnection | null = null;
let dispatch: AppDispatch | null = null;

const listeners = new Set<() => void>();

function publish(): void {
  listeners.forEach((listener) => listener());
}

/** Subscribes to this tab's call connection being replaced or closed; returns the unsubscribe. */
export function onDeskConnectionChange(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function currentConnection(): CallsConnection | null {
  return connection;
}

export interface DeskStreams {
  local: MediaStream | null;
  remote: MediaStream | null;
  video: MediaStream | null;
}

/**
 * The streams of this tab's call. Remembered here: the bridge comes up before the card
 * re-renders, so a card that subscribed only to future events would miss them.
 */
let streams: DeskStreams = { local: null, remote: null, video: null };

export function getDeskStreams(): DeskStreams {
  return streams;
}

/** Mutes or unmutes our microphone on this tab's call; returns the new state. */
export function setDeskMuted(muted: boolean): boolean {
  streams.local?.getAudioTracks().forEach((track) => {
    track.enabled = !muted;
  });
  publish();

  return muted;
}

export function getDeskMuted(): boolean {
  return Boolean(streams.local?.getAudioTracks().some((track) => !track.enabled));
}

/**
 * The tab is closing: an awaited request would be cut off with the page, so the socket is
 * closed (the server lets go of the sound) and the assistant is asked with `keepalive`.
 */
function onUnload(): void {
  const callId = connection?.callId;
  if (!callId) return;
  connection?.close();
  const { apiUrl, idInstance, apiTokenInstance } = store.getState().userReducer.credentials;
  const url = `${apiUrl.replace(/\/+$/, '')}/waInstance${idInstance}/callsAssistant/${apiTokenInstance}`;
  void fetch(url, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...loadAssistantSettings(), callId }),
  }).catch(() => undefined);
}

export function startDesk(appDispatch: AppDispatch): void {
  if (watcher) return;
  dispatch = appDispatch;
  watcher = getClient().watchCalls();
  watcher.addEventListener('change', (event) => {
    appDispatch(setPollError(null));
    appDispatch(setCalls(event.detail.calls));
  });
  watcher.addEventListener('updated', (event) => appDispatch(clearTaken(event.detail.call.callId)));
  watcher.addEventListener('ended', (event) => {
    if (connection?.callId === event.detail.callId) closeConnection();
  });
  watcher.addEventListener('error', (event) =>
    appDispatch(setPollError(describeError(event.detail.error)))
  );
  window.addEventListener('beforeunload', onUnload);
}

export function stopDesk(): void {
  window.removeEventListener('beforeunload', onUnload);
  // Leaving the page must not leave the person on the line in silence.
  const callId = connection?.callId;
  if (callId) void releaseToAssistant(callId).catch(() => undefined);
  watcher?.stop();
  watcher = null;
  closeConnection();
  dispatch = null;
}

function closeConnection(): void {
  if (!connection) return;
  connection.close();
  connection = null;
  streams = { local: null, remote: null, video: null };
  dispatch?.(setMyCall(null));
  publish();
}

/**
 * Sits this tab on the call: one call at a time, so a call already held goes to the
 * assistant first and the person on it is not left in silence. `force` takes the call from
 * another operator.
 */
export async function takeCall(callId: string, options: { force: boolean }): Promise<boolean> {
  const current = connection?.callId;
  if (current === callId && connection?.hasAudioBridge) return true;
  if (current && current !== callId) {
    // A failed hand-off must not keep the operator off the call they asked for.
    await releaseToAssistant(current).catch((error) => console.warn('hand-off failed', error));
  }
  closeConnection();

  const next = getClient().connectCalls({ callId });
  connection = next;
  next.addEventListener('taken', () => {
    if (connection !== next) return;
    connection = null;
    streams = { local: null, remote: null, video: null };
    dispatch?.(markTaken(callId));
    dispatch?.(setMyCall(null));
    publish();
  });
  next.addEventListener('local-stream-ready', (event) => {
    if (connection !== next) return;
    streams = { ...streams, local: event.detail };
    publish();
  });
  next.addEventListener('remote-stream-ready', (event) => {
    if (connection !== next) return;
    streams = { ...streams, remote: event.detail };
    publish();
  });
  next.addEventListener('remote-video', (event) => {
    if (connection !== next) return;
    streams = { ...streams, video: event.detail };
    publish();
  });
  dispatch?.(clearTaken(callId));
  dispatch?.(setMyCall(callId));
  publish();

  try {
    await next.startBridge({ force: options.force });
  } catch (error) {
    // Superseded by another call, or taken: the card already says so, no toast.
    if (connection !== next) return false;
    closeConnection();
    throw error;
  }
  publish();

  return connection === next;
}

/** Answers a ringing call on this tab: the sound first, so the first words are not lost. */
export async function answerCall(callId: string): Promise<void> {
  if (await takeCall(callId, { force: false })) await getClient().accept(callId);
}

export async function rejectCall(callId: string): Promise<void> {
  await getClient().reject(callId);
  if (connection?.callId === callId) closeConnection();
}

export async function hangUpCall(callId: string): Promise<void> {
  await getClient().hangUp(callId);
  if (connection?.callId === callId) closeConnection();
}

/**
 * Gives the call to the voice assistant. This tab lets go of the sound first: while a
 * browser holds it, the server refuses the assistant.
 */
export async function releaseToAssistant(callId: string): Promise<void> {
  if (connection?.callId === callId) {
    await connection.stopAudioBridge().catch(() => undefined);
    closeConnection();
  }
  // The server learns of our `stop` over the socket a moment later than this request may
  // arrive; until then it answers 409 because an operator still holds the sound.
  for (let attempt = 1; ; attempt += 1) {
    try {
      await getClient().assistant({ ...loadAssistantSettings(), callId });
      return;
    } catch (error) {
      const busy = error instanceof GreenApiError && error.status === 409;
      if (!busy || attempt >= ASSISTANT_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
}

/** Our camera on or off on this tab's call; the camera goes into the bridge before the server is told. */
export async function turnDeskCamera(on: boolean): Promise<void> {
  const target = connection;
  const callId = target?.callId;
  if (!target || !callId) return;

  await target.setCamera(on);
  publish();
  try {
    await (on ? getClient().startVideo(callId) : getClient().stopVideo(callId));
  } catch (error) {
    if (on) await target.setCamera(false).catch(() => undefined);
    publish();
    throw error;
  }
}

/** The peer asks for video: accept it, and send our camera when there is one. */
export async function acceptDeskVideo(): Promise<void> {
  const target = connection;
  const callId = target?.callId;
  if (!target || !callId) return;

  const cameraOn = await target
    .setCamera(true)
    .then(() => true)
    .catch(() => false);
  publish();
  await getClient().acceptVideo(callId);
  if (cameraOn) await turnDeskCamera(true);
}
