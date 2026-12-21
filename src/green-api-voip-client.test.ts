import { afterEach, describe, expect, it, vi } from 'vitest';

import { GreenApiError } from './errors';
import { GreenApiVoipClient } from './green-api-voip-client';

const OPTIONS = { idInstance: '1101', apiTokenInstance: 'tok', apiUrl: 'https://api.test' };

function respond(status: number, body: string) {
  const fetchMock = vi.fn(async () => new Response(body, { status }));
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

function sent(fetchMock: ReturnType<typeof respond>, index = 0) {
  const [url, init] = fetchMock.mock.calls[index] as unknown as [string, RequestInit];

  return { url, body: init.body ? JSON.parse(String(init.body)) : undefined };
}

afterEach(() => vi.unstubAllGlobals());

describe('GreenApiVoipClient', () => {
  it('dials a video call when asked, and an audio call as before', async () => {
    const fetchMock = respond(200, '{"callId":"C"}');
    const client = new GreenApiVoipClient(OPTIONS);

    await client.dial('79001234567', { video: true });
    await client.dial('79001234567');

    expect(sent(fetchMock, 0).body).toEqual({ chatId: '79001234567@c.us', video: true });
    expect(sent(fetchMock, 1).body).toEqual({ chatId: '79001234567@c.us' });
  });

  it.each([
    ['startVideo', 'start'],
    ['acceptVideo', 'accept'],
    ['stopVideo', 'stop'],
  ] as const)('%s sends callsVideo %s', async (method, action) => {
    const fetchMock = respond(200, '{"callId":"C"}');

    await new GreenApiVoipClient(OPTIONS)[method]();

    expect(sent(fetchMock).url).toBe('https://api.test/waInstance1101/callsVideo/tok');
    expect(sent(fetchMock).body).toEqual({ action });
  });

  it('hands the call to the assistant with only the settings that are set', async () => {
    const fetchMock = respond(200, '{"callId":"C"}');

    const result = await new GreenApiVoipClient(OPTIONS).assistant({
      provider: 'gemini',
      apiKey: 'AQ.k',
      model: '',
      voice: undefined,
      prompt: 'Be brief',
    });

    expect(result).toEqual({ callId: 'C' });
    expect(sent(fetchMock).url).toBe('https://api.test/waInstance1101/callsAssistant/tok');
    expect(sent(fetchMock).body).toEqual({
      provider: 'gemini',
      apiKey: 'AQ.k',
      prompt: 'Be brief',
    });
  });

  it('turns a refusal into GreenApiError with the reason swcore gave', async () => {
    respond(502, '{"message":"assistant_unavailable: insufficient_quota"}');

    const error = await new GreenApiVoipClient(OPTIONS).assistant().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GreenApiError);
    expect(error).toMatchObject({ method: 'callsAssistant', status: 502 });
    expect((error as GreenApiError).reason).toBe('assistant_unavailable: insufficient_quota');
    expect((error as GreenApiError).message).toBe(
      'callsAssistant failed: 502 {"message":"assistant_unavailable: insufficient_quota"}',
    );
  });

  it('gives the raw text as the reason when the body is not JSON', async () => {
    respond(502, 'Bad Gateway');

    const error = (await new GreenApiVoipClient(OPTIONS)
      .startVideo()
      .catch((e: unknown) => e)) as GreenApiError;

    expect(error.reason).toBe('Bad Gateway');
  });
});

describe('GreenApiVoipClient call center', () => {
  const client = () => new GreenApiVoipClient(OPTIONS);

  it('lists the calls of a busy instance', async () => {
    const fetchMock = respond(
      200,
      JSON.stringify({
        state: 'on-call',
        calls: [
          {
            callId: 'A',
            state: 'on-call',
            direction: 'incoming',
            wid: '79001234567@c.us',
            leg: 'operator',
            startedAt: 1765864800,
          },
        ],
      }),
    );

    const calls = await client().listCalls();

    expect(calls.map((call) => call.callId)).toEqual(['A']);
    expect(sent(fetchMock).url).toBe('https://api.test/waInstance1101/callsState/tok');
  });

  it('lists no calls when the instance is idle', async () => {
    respond(200, '{"state":"idle"}');

    expect(await client().listCalls()).toEqual([]);
  });

  it.each(['accept', 'reject', 'hangUp'] as const)(
    '%s sends the callId it is given',
    async (method) => {
      const fetchMock = respond(200, '{"callId":"B"}');

      await client()[method]('B');

      expect(sent(fetchMock).body).toEqual({ callId: 'B' });
    },
  );

  it('accept without a callId sends no body, as before', async () => {
    const fetchMock = respond(200, '{"callId":"C"}');

    await client().accept();

    expect(sent(fetchMock).body).toBeUndefined();
  });

  it.each([
    ['startVideo', 'start'],
    ['acceptVideo', 'accept'],
    ['stopVideo', 'stop'],
  ] as const)('%s sends the action and the callId', async (method, action) => {
    const fetchMock = respond(200, '{"callId":"B"}');

    await client()[method]('B');

    expect(sent(fetchMock).body).toEqual({ action, callId: 'B' });
  });

  it('assistant sends the callId with the overrides', async () => {
    const fetchMock = respond(200, '{"callId":"B"}');

    await client().assistant({ callId: 'B', voice: 'alloy', model: '' });

    expect(sent(fetchMock).body).toEqual({ callId: 'B', voice: 'alloy' });
  });
});
