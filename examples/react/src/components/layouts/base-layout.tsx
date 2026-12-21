import { FC, useEffect, useState } from 'react';

import { CallInfo, CallState } from '@green-api/whatsapp-calls';
import { Layout } from 'antd';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';

import Header from 'components/header';
import IncomingCall from 'components/incoming-call';
import { notifyError } from 'components/notify-error';
import { useAppSelector } from 'hooks/redux';
import { useActions } from 'hooks/useActions';
import { useCallsConnection } from 'hooks/useCallsConnection';
import { Routes } from 'router/routes';
import { selectAuth, selectCredentials } from 'store/slices/user-slice';
import { getClient, handToAssistant } from 'voip';

const BaseLayout: FC = () => {
  const { idInstance, apiTokenInstance, apiUrl } = useAppSelector(selectCredentials);
  const isAuth = useAppSelector(selectAuth);

  const navigate = useNavigate();
  // The call center shows every ringing call as a card of its own; the popup would cover them.
  const onDesk = useLocation().pathname === Routes.DESK;

  const { setHasActiveCall } = useActions();
  const connection = useCallsConnection();

  const [incoming, setIncoming] = useState<CallInfo | null>(null);
  const [incomingVideo, setIncomingVideo] = useState(false);

  useEffect(() => {
    if (!isAuth || !idInstance || !apiTokenInstance || !apiUrl) {
      navigate(Routes.AUTH);
    }
  }, [isAuth, navigate]);

  useEffect(() => {
    if (!connection) {
      return;
    }

    const onIncoming = (event: Event) => setIncoming((event as CustomEvent<CallInfo>).detail);

    // The caller gave up, or another device answered: the prompt has to go by itself, or it
    // would sit there offering a call that no longer exists.
    const onEnded = () => setIncoming(null);

    const onState = (event: Event) => {
      const state = (event as CustomEvent<CallState>).detail;

      if (state.state !== 'inc-call') {
        setIncoming(null);
      }
      setIncomingVideo(state.state === 'inc-call' && Boolean(state.video));
    };

    connection.addEventListener('incoming-call', onIncoming);
    connection.addEventListener('end-call', onEnded);
    connection.addEventListener('state', onState);

    return () => {
      connection.removeEventListener('incoming-call', onIncoming);
      connection.removeEventListener('end-call', onEnded);
      connection.removeEventListener('state', onState);
    };
  }, [connection]);

  // Answering is two steps: accept tells the server, and the audio bridge is what actually
  // carries the sound. Signalling comes first — an offer without a call is refused.
  const answer = async (video: boolean) => {
    setIncoming(null);

    try {
      await getClient().accept();
      await connection?.startBridge({ video });

      setHasActiveCall(true);
      navigate(`/call/${idInstance}`);
    } catch (err) {
      notifyError(err);
    }
  };

  const onAssistant = async () => {
    const offered = incoming;
    setIncoming(null);

    try {
      await handToAssistant();
      setHasActiveCall(true);
      navigate(`/call/${idInstance}`);
    } catch (err) {
      // The refusal leaves the call ringing: put the prompt back while it still rings.
      if (connection?.state?.state === 'inc-call') setIncoming(offered);
      notifyError(err, 'The assistant did not take the call');
    }
  };

  const onAccept = () => answer(false);
  const onAcceptVideo = () => answer(true);

  const onReject = async () => {
    setIncoming(null);

    try {
      await getClient().reject();
    } catch (err) {
      notifyError(err);
    }
  };

  return (
    <Layout className="app">
      <Header />
      <Layout.Content>
        <Outlet />
      </Layout.Content>
      {incoming && !onDesk && (
        <IncomingCall
          info={incoming}
          video={incomingVideo}
          onAccept={onAccept}
          onAcceptVideo={onAcceptVideo}
          onAssistant={onAssistant}
          onReject={onReject}
        />
      )}
    </Layout>
  );
};

export default BaseLayout;
