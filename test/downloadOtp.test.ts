import {strict as assert} from 'node:assert';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {CapsyraApiError, CapsyraClient} from '../src';

const CREATE_URL =
  'https://api.example.test/api/omnicapsule/7/files/abc123/download';
const POLL_URL = 'https://api.example.test/api/downloadrequest/12';
const FETCH_URL = 'https://api.example.test/d/12';

const realFetch = globalThis.fetch;
let sent: Array<{url: string; otp: string | null}>;
let createReply: () => Response;

function reply(url: string): Response {
  switch (url) {
    case CREATE_URL:
      return createReply();
    case POLL_URL:
      return Response.json({id: 12, state: 'ready'});
    case FETCH_URL:
      return new Response('file bytes');
    default:
      throw new Error(`Unexpected request to ${url}`);
  }
}

function newClient(): CapsyraClient {
  return new CapsyraClient({
    baseUrl: 'https://api.example.test',
    auth: {
      grantType: 'token',
      accessToken: 'access-token',
      expiresAt: Date.now() + 60 * 60 * 1000,
    },
  });
}

beforeEach(() => {
  sent = [];
  createReply = () =>
    Response.json({request: {id: 12, state: 'created'}, url: '/d/12'});
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    sent.push({url, otp: new Headers(init?.headers).get('X-OTP-Token')});
    return reply(url);
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

void describe('the 2FA code of a download', () => {
  void it('is sent by requestDownload', async () => {
    const {request} = await newClient().files.requestDownload(7, 'abc123', {
      otpToken: '123456',
    });

    assert.equal(request.id, 12);
    assert.deepEqual(sent, [{url: CREATE_URL, otp: '123456'}]);
  });

  void it('is sent by downloadFile on the request that creates the download only', async () => {
    const file = await newClient().files.downloadFile(7, 'abc123', {
      otpToken: '123456',
      pollIntervalMs: 1,
    });

    assert.equal(file.data.toString(), 'file bytes');
    assert.deepEqual(sent, [
      {url: CREATE_URL, otp: '123456'},
      {url: POLL_URL, otp: null},
      {url: FETCH_URL, otp: null},
    ]);
  });

  void it('when refused, makes downloadFile throw the 401 with its code, without polling', async () => {
    createReply = () =>
      Response.json(
        {
          message: 'Invalid or expired OTP code.',
          code: 'OTP_INVALID',
          object: 'otpMiddleware',
          statusCode: 401,
        },
        {status: 401},
      );

    await assert.rejects(
      newClient().files.downloadFile(7, 'abc123', {otpToken: '000000'}),
      (err: unknown) =>
        err instanceof CapsyraApiError &&
        err.status === 401 &&
        err.code === 'OTP_INVALID',
    );
    assert.deepEqual(sent, [{url: CREATE_URL, otp: '000000'}]);
  });

  void it('is left out when not given', async () => {
    const {files} = newClient();

    await files.requestDownload(7, 'abc123');
    await files.download(12);
    await files.downloadFile(7, 'abc123', {pollIntervalMs: 1});

    assert.deepEqual(sent, [
      {url: CREATE_URL, otp: null},
      {url: FETCH_URL, otp: null},
      {url: CREATE_URL, otp: null},
      {url: POLL_URL, otp: null},
      {url: FETCH_URL, otp: null},
    ]);
  });
});
