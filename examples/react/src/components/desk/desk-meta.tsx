import { ReactNode, useMemo, useState } from 'react';

import { CallRecord } from '@green-api/whatsapp-calls';
import { Call, HeadsetMic, SmartToy } from '@mui/icons-material';

import { formatAddress } from 'common';
import { notifyError } from 'components/notify-error';
import { useAppSelector } from 'hooks/redux';
import { useGetContactsQuery } from 'services/endpoints';
import { selectCredentials } from 'store/slices/user-slice';

export type Line = 'me' | 'assistant' | 'operator' | 'nobody';

export const STATE_LABEL: Record<CallRecord['state'], string> = {
  'inc-call': 'Ringing',
  'out-call': 'Calling',
  'on-call': 'Talking',
};

export const LINE: Record<Line, { label: string; icon: ReactNode }> = {
  me: { label: 'You', icon: <HeadsetMic sx={{ fontSize: 15 }} /> },
  assistant: { label: 'Assistant', icon: <SmartToy sx={{ fontSize: 15 }} /> },
  operator: { label: 'Operator', icon: <HeadsetMic sx={{ fontSize: 15 }} /> },
  nobody: { label: 'Nobody', icon: <Call sx={{ fontSize: 15 }} /> },
};

export const lineOf = (call: CallRecord, mine: boolean): Line => {
  if (mine) return 'me';
  if (call.leg === 'assistant') return 'assistant';
  if (call.leg === 'operator') return 'operator';

  return 'nobody';
};

/** Ringing and nobody on it yet: the calls the queue exists for. */
export const isWaiting = (call: CallRecord, mine: boolean): boolean =>
  !mine && call.state === 'inc-call' && call.leg === 'none';

/** The talk time once answered, the ringing time before. */
export const sinceOf = (call: CallRecord): number => call.answeredAt ?? call.startedAt;

/**
 * The caller's name and number. A call from a LID still has a phone when the server resolved
 * it, and the contact list knows both a peer's phone and LID.
 */
export const usePeer = (wid: string, phone?: string): { name: string; address: string } => {
  const credentials = useAppSelector(selectCredentials);
  const { data: contacts } = useGetContactsQuery(credentials, { skip: !credentials.idInstance });

  const known = useMemo(
    () => contacts?.find((contact) => contact.id === wid || contact.lid === wid),
    [contacts, wid]
  );

  return {
    name: known?.contactName?.trim() || known?.name?.trim() || '',
    address: formatAddress(phone || (wid.endsWith('@lid') && known?.id) || wid),
  };
};

/** Runs one action at a time and turns its failure into a toast. */
export const useRun = (): [boolean, (action: () => Promise<unknown>) => () => Promise<void>] => {
  const [busy, setBusy] = useState(false);

  const run = (action: () => Promise<unknown>) => async () => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      notifyError(err);
    } finally {
      setBusy(false);
    }
  };

  return [busy, run];
};
