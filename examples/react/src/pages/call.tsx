import { FC, useEffect, useMemo, useRef, useState } from 'react';

import { CallState } from '@green-api/whatsapp-calls';
import {
  CallEnd,
  Headset,
  Mic,
  MicOff,
  SmartToy,
  Videocam,
  VideocamOff,
} from '@mui/icons-material';
import { Button, notification } from 'antd';
import { Navigate } from 'react-router-dom';

import { formatAddress } from 'common';
import CallVideo from 'components/call-video';
import CountUpTimer from 'components/count-up-timer';
import { notifyError } from 'components/notify-error';
import PeerAvatar from 'components/peer-avatar';
import StreamVisualizer from 'components/stream-visualizer';
import { useAppSelector } from 'hooks/redux';
import { useActions } from 'hooks/useActions';
import { useCallsConnection } from 'hooks/useCallsConnection';
import { LOCAL_VIDEO, REMOTE_VIDEO, useVoip } from 'hooks/useVoip';
import { Routes } from 'router/routes';
import { useGetContactsQuery } from 'services/endpoints';
import { selectHasActiveCall } from 'store/slices/call-slice';
import { selectCredentials } from 'store/slices/user-slice';
import 'styles/pages/call.css';
import {
  acceptPeerVideo,
  getAssistantTalking,
  getCameraOn,
  getClient,
  getMicrophoneState,
  getRemoteVideo,
  handToAssistant,
  onAssistantChange,
  onMicrophoneChange,
  onVideoChange,
  setMicrophoneMuted,
  takeBack,
  turnCamera,
} from 'voip';
import { startRingback } from 'voip/ringing';

/** Initials only make sense for a name; a bare address gets the icon instead. */
const initialsOf = (label: string): string =>
  /^[\d\s+]+$/.test(label) || !label
    ? ''
    : label
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
        .toUpperCase();

const Call: FC = () => {
  const { provideMediaRef, remoteMediaStream, localMediaStream } = useVoip();
  const hasActiveCall = useAppSelector(selectHasActiveCall);

  const { setHasActiveCall } = useActions();

  // Rendered from the module rather than from a copy of it: the microphone can change under
  // this screen — a reconnect replaces it mid-call — and a button that only remembers its
  // own clicks would go on claiming a mute that no longer holds.
  const [mic, setMic] = useState(getMicrophoneState);
  const [status, setStatus] = useState('Connecting…');
  const [peerName, setPeerName] = useState('');
  const [peerChatId, setPeerChatId] = useState('');
  const connection = useCallsConnection();

  const credentials = useAppSelector(selectCredentials);
  // Served from the cache the main screen already filled; the call screen only reads it.
  const { data: contacts } = useGetContactsQuery(credentials, { skip: !credentials.idInstance });

  /**
   * The peer among the saved contacts, matched on either of its addresses.
   *
   * The state frame names the peer only when WhatsApp has a pushname for it, which it often
   * has not — a call from a LID arrives as bare digits. The contact list holds both the
   * number and the LID for the same person, so it can put a name to either.
   */
  const known = useMemo(
    () => contacts?.find((contact) => contact.id === peerChatId || contact.lid === peerChatId),
    [contacts, peerChatId]
  );

  const name = peerName || known?.contactName?.trim() || known?.name?.trim() || '';
  const address = peerChatId ? formatAddress(peerChatId) : '';

  useEffect(() => {
    if (!connection) {
      return;
    }

    // `cause` is the server's own word for why the call ended — `hangup`, `timeout`,
    // `accepted_elsewhere` and so on. It is absent when our own socket dropped.
    const endCallHandler = (event: Event) => {
      const { cause } = (event as CustomEvent<{ cause?: string }>).detail;

      setHasActiveCall(false);

      notification.info({
        message: cause ? `Call ended: ${cause}` : 'Call ended',
        duration: 10,
      });
    };

    const apply = (state: CallState) => {
      setStatus(state.state === 'on-call' ? 'In call' : 'Ringing…');
      setPeerName(state.info?.name?.trim() ?? '');
      setPeerChatId(state.info?.wid ?? '');
    };

    const callStateHandler = (event: Event) => apply((event as CustomEvent<CallState>).detail);

    connection.addEventListener('end-call', endCallHandler);
    connection.addEventListener('state', callStateHandler);

    // The state frame that started this call arrived before the screen existed.
    if (connection.state) {
      apply(connection.state);
    }

    return () => {
      connection.removeEventListener('end-call', endCallHandler);
      connection.removeEventListener('state', callStateHandler);
    };
  }, [connection]);

  // Subscribed after the first read, and read again on subscribing: the microphone may have
  // arrived between the two, and a listener alone would never hear about what it missed.
  useEffect(() => {
    setMic(getMicrophoneState());

    return onMicrophoneChange(setMic);
  }, []);

  /** The call's video as the module sees it: re-read whenever anything about it changes. */
  const readVideo = () => ({
    video: Boolean(connection?.state?.video),
    requested: Boolean(connection?.state?.videoRequested),
    orientation: connection?.state?.videoOrientation ?? 0,
    cameraOn: getCameraOn(),
    remote: getRemoteVideo(),
  });
  const [video, setVideo] = useState(readVideo);
  // The peer's offer to switch to video: raised when video appears while our camera is off,
  // and put away by "Just watch", by our camera coming on, or by video going away. It is not
  // raised again when we turn our own camera off — the peer's video simply goes on.
  const [peerOffer, setPeerOffer] = useState(false);
  const hadVideo = useRef(video.video);

  useEffect(() => {
    setVideo(readVideo());

    return onVideoChange(() => setVideo(readVideo()));
  }, [connection]);

  useEffect(() => {
    // The phone asking to switch is the usual way in; video simply appearing while our camera
    // is off is the other (the call came in as video and was answered without the camera).
    if (video.requested && !video.cameraOn) setPeerOffer(true);
    else if (video.video && !hadVideo.current && !video.cameraOn) setPeerOffer(true);
    else if ((!video.video && !video.requested) || video.cameraOn) setPeerOffer(false);
    hadVideo.current = video.video;
  }, [video.video, video.requested, video.cameraOn]);

  useEffect(() => {
    if (!connection) return;

    const onCameraRefused = (event: Event) =>
      notification.warning({
        message: 'No access to the camera',
        description: (event as CustomEvent<{ message: string }>).detail.message,
      });

    connection.addEventListener('camera-unavailable', onCameraRefused);

    return () => connection.removeEventListener('camera-unavailable', onCameraRefused);
  }, [connection]);

  const onToggleCamera = async () => {
    try {
      await turnCamera(!video.cameraOn);
    } catch (err) {
      notifyError(err, 'Camera');
    }
  };

  const onAcceptVideo = async () => {
    try {
      await acceptPeerVideo();
    } catch (err) {
      notifyError(err, 'Camera');
    }
  };

  const [assistant, setAssistant] = useState(getAssistantTalking);

  useEffect(() => {
    setAssistant(getAssistantTalking());

    return onAssistantChange(() => setAssistant(getAssistantTalking()));
  }, []);

  const onHandToAssistant = async () => {
    try {
      await handToAssistant();
    } catch (err) {
      notifyError(err, 'The assistant did not take the call');
    }
  };

  const onTakeBack = async () => {
    try {
      await takeBack();
    } catch (err) {
      notifyError(err, 'Could not take the call back');
    }
  };

  const peerVideoOffered = !assistant && peerOffer;
  const showVideo = !assistant && (video.video || video.cameraOn);

  const { available: canMute, muted } = mic;
  const onToggleMute = () => setMicrophoneMuted(!muted);

  const ringing = status !== 'In call';

  // Ringback for as long as the far end has not picked up. Declared above the redirect
  // below so the hook order never depends on whether a call is up.
  useEffect(() => {
    if (!hasActiveCall || !ringing) {
      return;
    }

    return startRingback();
  }, [hasActiveCall, ringing]);

  const onClickEndCall = async () => {
    try {
      await getClient().hangUp();
      setHasActiveCall(false);
    } catch (err) {
      notifyError(err);
    }
  };

  if (!hasActiveCall) {
    return <Navigate to={Routes.MAIN} replace />;
  }

  return (
    <div className="page">
      <div className="card call-card">
        <PeerAvatar
          chatId={peerChatId}
          fallback={initialsOf(name)}
          size="lg"
          className={ringing ? 'call-card__avatar--ringing' : ''}
        />

        {/* The name leads when there is one, and the address stays underneath rather than
            being replaced by it: on a call you want to know both who it is and on which of
            their addresses you reached them. With no name the address is the heading, and
            repeating it below would say nothing twice. */}
        <div className="call-card__who">
          <h1 className="call-card__name">{name || address || 'Unknown number'}</h1>
          {name && address && <div className="call-card__address">{address}</div>}
          <div className="call-card__status">{assistant ? 'Assistant is talking' : status}</div>
        </div>

        <div className="call-card__timer">
          <CountUpTimer />
        </div>

        {peerVideoOffered && (
          <div className="call-video-offer" role="status">
            <span className="call-video-offer__text">
              {video.requested ? 'The peer asks to switch to video' : 'The peer turned on video'}
            </span>
            <Button type="primary" onClick={onAcceptVideo}>
              Accept
            </Button>
            <Button onClick={() => setPeerOffer(false)}>Just watch</Button>
          </div>
        )}

        {showVideo && (
          <CallVideo
            remote={video.remote}
            local={localMediaStream.current}
            orientation={video.orientation}
          />
        )}

        {!assistant && (
          <div className="call-card__waves">
            <figure className="wave">
              <div className="wave__canvas">
                {localMediaStream.current && (
                  <StreamVisualizer remoteStream={localMediaStream.current} />
                )}
              </div>
              {/* Says why the meter is flat: a muted mic looks exactly like a broken one. */}
              <figcaption className={`wave__label ${muted ? 'wave__label--muted' : ''}`}>
                {muted ? 'You · muted' : 'You'}
              </figcaption>
            </figure>
            <figure className="wave">
              <div className="wave__canvas">
                {remoteMediaStream.current && (
                  <StreamVisualizer remoteStream={remoteMediaStream.current} />
                )}
              </div>
              <figcaption className="wave__label">Peer</figcaption>
            </figure>
          </div>
        )}

        <div className="call-card__controls">
          {/* Muting is local: the track stops producing sound, and nothing is sent to the
              server about it — so the peer hears silence rather than being told. */}
          {assistant ? (
            <Button
              onClick={onTakeBack}
              shape="circle"
              className="call-card__control"
              aria-label="Take the call back"
              title="Take the call back"
              icon={<Headset sx={{ fontSize: 26 }} />}
            />
          ) : (
            <>
              <Button
                onClick={onToggleMute}
                disabled={!canMute}
                shape="circle"
                className={`call-card__control ${muted ? 'call-card__control--on' : ''}`}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={muted}
                icon={muted ? <MicOff sx={{ fontSize: 26 }} /> : <Mic sx={{ fontSize: 26 }} />}
              />

              <Button
                onClick={onToggleCamera}
                shape="circle"
                className={`call-card__control ${video.cameraOn ? 'call-card__control--on' : ''}`}
                aria-label={video.cameraOn ? 'Turn camera off' : 'Turn camera on'}
                aria-pressed={video.cameraOn}
                icon={
                  video.cameraOn ? (
                    <Videocam sx={{ fontSize: 26 }} />
                  ) : (
                    <VideocamOff sx={{ fontSize: 26 }} />
                  )
                }
              />

              <Button
                onClick={onHandToAssistant}
                shape="circle"
                className="call-card__control"
                aria-label="Hand to the assistant"
                title="Hand to the assistant"
                icon={<SmartToy sx={{ fontSize: 26 }} />}
              />
            </>
          )}

          <Button
            onClick={onClickEndCall}
            type="primary"
            danger
            shape="circle"
            className="call-card__hangup"
            aria-label="Hang up"
            icon={<CallEnd sx={{ fontSize: 26 }} />}
          />
        </div>
      </div>

      {/* Where the sound actually comes out. Hidden, never removed. */}
      <div className="call-audio">
        <audio ref={(node) => provideMediaRef(LOCAL_VIDEO, node)} autoPlay muted />
        <audio ref={(node) => provideMediaRef(REMOTE_VIDEO, node)} autoPlay />
      </div>
    </div>
  );
};

export default Call;
