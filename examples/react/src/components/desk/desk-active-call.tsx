import { FC, ReactNode, useEffect, useRef, useState } from 'react';

import { CallRecord } from '@green-api/whatsapp-calls';
import {
  CallEnd,
  HeadsetMic,
  Mic,
  MicOff,
  SmartToy,
  Videocam,
  VideocamOff,
} from '@mui/icons-material';
import { Button, Tooltip } from 'antd';

import { sinceOf, STATE_LABEL, usePeer, useRun } from './desk-meta';
import CallVideo from 'components/call-video';
import PeerAvatar from 'components/peer-avatar';
import { elapsedSince } from 'utils';
import {
  acceptDeskVideo,
  currentConnection,
  getDeskMuted,
  getDeskStreams,
  hangUpCall,
  onDeskConnectionChange,
  releaseToAssistant,
  setDeskMuted,
  turnDeskCamera,
} from 'voip/desk';

interface ControlProps {
  title: string;
  icon: ReactNode;
  kind?: 'reject' | 'active';
  disabled?: boolean;
  onClick: () => void;
}

const Control: FC<ControlProps> = ({ title, icon, kind, disabled, onClick }) => (
  <Tooltip title={title}>
    <Button
      className={`desk-control ${kind ? `desk-control--${kind}` : ''}`.trim()}
      shape="circle"
      aria-label={title}
      icon={icon}
      disabled={disabled}
      onClick={onClick}
    />
  </Tooltip>
);

/** The operator's own call: the only one with sound, video and controls. */
const DeskActiveCall: FC<{ call: CallRecord; now: number }> = ({ call, now }) => {
  const { name, address } = usePeer(call.wid, call.phone);
  const [busy, run] = useRun();
  const [, setVersion] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => onDeskConnectionChange(() => setVersion((v) => v + 1)), []);

  const streams = getDeskStreams();

  useEffect(() => {
    if (audioRef.current) audioRef.current.srcObject = streams.remote;
  }, [streams.remote]);

  const muted = getDeskMuted();
  const cameraOn = Boolean(currentConnection()?.cameraOn);

  return (
    <section className="desk-active">
      <div className="desk-active__head">
        <PeerAvatar chatId={call.wid} size="lg" fallback={name ? name[0].toUpperCase() : ''} />
        <div className="desk-active__who">
          <div className="desk-active__name">{name || address}</div>
          {name && <div className="desk-active__address">{address}</div>}
          <span className={`desk-tag desk-tag--${call.state}`}>
            <span className="desk-tag__dot" />
            {STATE_LABEL[call.state]}
          </span>
        </div>
        <div className="desk-active__timer">{elapsedSince(sinceOf(call), now)}</div>
      </div>

      {call.video && (
        <div className="desk-active__video">
          <CallVideo
            remote={streams.video}
            local={streams.local}
            orientation={call.videoOrientation ?? 0}
          />
        </div>
      )}

      {call.videoRequested && (
        <div className="desk-active__notice">
          The caller wants to switch to video
          <Button size="small" type="primary" loading={busy} onClick={run(acceptDeskVideo)}>
            Accept video
          </Button>
        </div>
      )}

      <div className="desk-active__controls">
        <Control
          title={muted ? 'Unmute' : 'Mute'}
          kind={muted ? 'active' : undefined}
          icon={muted ? <MicOff /> : <Mic />}
          onClick={() => setDeskMuted(!muted)}
        />
        <Control
          title={cameraOn ? 'Camera off' : 'Camera on'}
          kind={cameraOn ? 'active' : undefined}
          icon={cameraOn ? <Videocam /> : <VideocamOff />}
          disabled={busy}
          onClick={run(() => turnDeskCamera(!cameraOn))}
        />
        <Control
          title="Hand to the assistant"
          icon={<SmartToy />}
          disabled={busy}
          onClick={run(() => releaseToAssistant(call.callId))}
        />
        <Control
          title="Hang up"
          kind="reject"
          icon={<CallEnd />}
          disabled={busy}
          onClick={run(() => hangUpCall(call.callId))}
        />
      </div>

      <audio ref={audioRef} autoPlay />
    </section>
  );
};

export const DeskNoActiveCall: FC = () => (
  <section className="desk-active desk-active--empty">
    <HeadsetMic sx={{ fontSize: 40 }} />
    <div className="desk-active__name">You are free</div>
    <div className="desk-active__address">
      Answer a waiting call or take one over from the queue.
    </div>
  </section>
);

export default DeskActiveCall;
