import { FC, useEffect, useMemo, useState } from 'react';

import { CallRecord } from '@green-api/whatsapp-calls';
import { Call } from '@mui/icons-material';
import { Button, Segmented } from 'antd';

import DeskActiveCall, { DeskNoActiveCall } from 'components/desk/desk-active-call';
import { isWaiting, useRun } from 'components/desk/desk-meta';
import DeskQueueRow from 'components/desk/desk-queue-row';
import { useAppDispatch, useAppSelector } from 'hooks/redux';
import { useCallsConnection } from 'hooks/useCallsConnection';
import { selectDesk } from 'store/slices/desk-slice';
import 'styles/pages/desk.css';
import { answerCall, startDesk, stopDesk } from 'voip/desk';

type Filter = 'all' | 'waiting' | 'assistant' | 'operator';

const matches = (filter: Filter, call: CallRecord, mine: boolean): boolean => {
  if (filter === 'waiting') return isWaiting(call, mine);
  if (filter === 'assistant') return call.leg === 'assistant';
  if (filter === 'operator') return mine || call.leg === 'operator';

  return true;
};

/** Waiting calls first, the longest wait on top; then the rest by age. */
const queueOrder =
  (myCallId: string | null) =>
  (a: CallRecord, b: CallRecord): number => {
    const wa = isWaiting(a, a.callId === myCallId) ? 0 : 1;
    const wb = isWaiting(b, b.callId === myCallId) ? 0 : 1;

    return wa - wb || a.startedAt - b.startedAt;
  };

/**
 * The call center: a queue of every call of the instance and, beside it, the one call this
 * tab talks on. The queue stays one line per call so a busy hour still fits on the screen.
 */
const Desk: FC = () => {
  const dispatch = useAppDispatch();
  const { calls, myCallId, takenCallIds, pollError } = useAppSelector(selectDesk);
  const [now, setNow] = useState(Date.now());
  const [filter, setFilter] = useState<Filter>('all');
  const [answering, run] = useRun();

  // After a reload the client comes up only once the layout has restored the credentials.
  const ready = Boolean(useCallsConnection());

  useEffect(() => {
    if (!ready) return;
    startDesk(dispatch);

    return () => stopDesk();
  }, [dispatch, ready]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);

    return () => window.clearInterval(timer);
  }, []);

  const sorted = useMemo(() => [...calls].sort(queueOrder(myCallId)), [calls, myCallId]);
  const count = (f: Filter) => calls.filter((c) => matches(f, c, c.callId === myCallId)).length;
  const waiting = sorted.filter((c) => isWaiting(c, c.callId === myCallId));
  const visible = sorted.filter((c) => matches(filter, c, c.callId === myCallId));
  const mine = calls.find((c) => c.callId === myCallId);

  const options = (
    [
      ['all', 'All'],
      ['waiting', 'Waiting'],
      ['assistant', 'Assistant'],
      ['operator', 'Operators'],
    ] as const
  ).map(([value, label]) => ({ value, label: `${label} ${count(value)}` }));

  return (
    <div className="page desk-page">
      <div className="desk-page__top">
        <h2 className="desk-page__title">Call center</h2>
        <span className={`desk-page__poll ${pollError ? 'desk-page__poll--error' : ''}`}>
          <span className="desk-page__poll-dot" />
          {pollError ? `Polling failed: ${pollError}` : 'Live'}
        </span>
        <Button
          className="desk-page__next"
          type="primary"
          icon={<Call sx={{ fontSize: 18 }} />}
          disabled={!waiting.length || Boolean(mine)}
          loading={answering}
          onClick={run(() => answerCall(waiting[0].callId))}
        >
          Answer next{waiting.length ? ` (${waiting.length})` : ''}
        </Button>
      </div>

      <div className="desk-page__body">
        <section className="desk-queue">
          <div className="desk-queue__bar">
            <Segmented<Filter> options={options} value={filter} onChange={setFilter} />
          </div>
          <div className="desk-queue__list">
            {visible.length === 0 ? (
              <div className="desk-queue__empty">
                {calls.length === 0 ? 'No calls right now.' : 'Nothing in this view.'}
              </div>
            ) : (
              visible.map((call) => (
                <DeskQueueRow
                  key={call.callId}
                  call={call}
                  mine={call.callId === myCallId}
                  taken={takenCallIds.includes(call.callId)}
                  now={now}
                />
              ))
            )}
          </div>
        </section>

        <aside className="desk-page__side">
          {mine ? <DeskActiveCall call={mine} now={now} /> : <DeskNoActiveCall />}
        </aside>
      </div>
    </div>
  );
};

export default Desk;
