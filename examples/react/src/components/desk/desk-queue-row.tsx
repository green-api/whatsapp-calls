import { FC } from 'react';

import { CallRecord } from '@green-api/whatsapp-calls';
import { Call, CallEnd, CallMade, SmartToy, Videocam } from '@mui/icons-material';
import { Button, Tooltip } from 'antd';

import { isWaiting, LINE, lineOf, sinceOf, STATE_LABEL, usePeer, useRun } from './desk-meta';
import PeerAvatar from 'components/peer-avatar';
import { elapsedSince } from 'utils';
import { answerCall, rejectCall, releaseToAssistant, takeCall } from 'voip/desk';

interface DeskQueueRowProps {
  call: CallRecord;
  mine: boolean;
  taken: boolean;
  now: number;
}

/** One line of the queue: who, how long, who has it, and the one or two moves that fit. */
const DeskQueueRow: FC<DeskQueueRowProps> = ({ call, mine, taken, now }) => {
  const { name, address } = usePeer(call.wid, call.phone);
  const [busy, run] = useRun();
  const line = lineOf(call, mine);
  const waiting = isWaiting(call, mine);

  const classes = [
    'desk-row',
    waiting && 'desk-row--waiting',
    mine && 'desk-row--mine',
    taken && 'desk-row--taken',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <PeerAvatar chatId={call.wid} fallback={name ? name[0].toUpperCase() : ''} />

      <div className="desk-row__who">
        <div className="desk-row__name">
          {call.direction === 'outgoing' && <CallMade sx={{ fontSize: 14 }} />}
          {name || address}
          {call.video && <Videocam sx={{ fontSize: 15 }} />}
        </div>
        {name && <div className="desk-row__address">{address}</div>}
      </div>

      <span className={`desk-tag desk-tag--${call.state}`}>
        <span className="desk-tag__dot" />
        {STATE_LABEL[call.state]}
      </span>

      <span className={`desk-tag desk-tag--line-${taken ? 'taken' : line}`}>
        {LINE[line].icon}
        {taken ? 'Taken from you' : LINE[line].label}
      </span>

      <span className="desk-row__timer">{elapsedSince(sinceOf(call), now)}</span>

      <div className="desk-row__actions">
        {waiting && (
          <>
            <Tooltip title="Reject">
              <Button
                className="desk-icon desk-icon--reject"
                shape="circle"
                size="small"
                aria-label="Reject"
                icon={<CallEnd sx={{ fontSize: 16 }} />}
                disabled={busy}
                onClick={run(() => rejectCall(call.callId))}
              />
            </Tooltip>
            <Tooltip title="Hand to the assistant">
              <Button
                className="desk-icon"
                shape="circle"
                size="small"
                aria-label="Hand to the assistant"
                icon={<SmartToy sx={{ fontSize: 16 }} />}
                disabled={busy}
                onClick={run(() => releaseToAssistant(call.callId))}
              />
            </Tooltip>
            <Button
              className="desk-row__main"
              type="primary"
              size="small"
              icon={<Call sx={{ fontSize: 16 }} />}
              loading={busy}
              onClick={run(() => answerCall(call.callId))}
            >
              Answer
            </Button>
          </>
        )}
        {!waiting && !mine && (
          <Button
            className="desk-row__main"
            size="small"
            loading={busy}
            onClick={run(() => takeCall(call.callId, { force: true }))}
          >
            Take over
          </Button>
        )}
        {mine && <span className="desk-row__mine">On your line</span>}
      </div>
    </div>
  );
};

export default DeskQueueRow;
