import {strict as assert} from 'node:assert';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {
  CapsyraApiError,
  CapsyraClient,
  FileVersion,
  isPaymentRequired,
} from '../src';

const unpaid = {
  message: 'This file version can be downloaded once it is paid',
  object: 'DownloadRequestController',
  statusCode: 402,
};

const version: FileVersion = {
  versionId: 'abc123',
  size: '42',
  fileKey: 'invoice.pdf',
  tags: [],
  omnicapsuleId: 7,
  hubId: null,
  downloadAvailable: false,
};

const realFetch = globalThis.fetch;
let sentUrls: string[];
let reply: (url: string) => Response;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'Content-Type': 'application/json'},
  });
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
  sentUrls = [];
  reply = () => jsonResponse(402, unpaid);
  globalThis.fetch = async input => {
    const url = String(input);
    sentUrls.push(url);
    return reply(url);
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

void describe('an unpaid file version', () => {
  async function assertPaymentRequired(call: Promise<unknown>): Promise<void> {
    await assert.rejects(call, (err: unknown) => {
      assert.ok(isPaymentRequired(err));
      assert.equal(err.message, unpaid.message);
      return true;
    });
  }

  void it('makes requestDownload throw a 402', async () => {
    await assertPaymentRequired(newClient().files.requestDownload(7, 'abc123'));
  });

  void it('makes download of an earlier request throw a 402', async () => {
    await assertPaymentRequired(newClient().files.download(12));
    assert.deepEqual(sentUrls, ['https://api.example.test/d/12']);
  });

  void it('makes downloadFile throw the 402 without polling', async () => {
    await assertPaymentRequired(newClient().files.downloadFile(7, 'abc123'));
    assert.deepEqual(sentUrls, [
      'https://api.example.test/api/omnicapsule/7/files/abc123/download',
    ]);
  });

  void it('is returned with downloadAvailable false', async () => {
    reply = () => jsonResponse(200, version);

    const returned = await newClient().files.get(7, 'abc123');

    assert.deepEqual(returned, version);
  });
});

void describe('isPaymentRequired', () => {
  void it('is false for other API errors and plain errors', () => {
    assert.equal(
      isPaymentRequired(new CapsyraApiError(403, 'Forbidden')),
      false,
    );
    assert.equal(isPaymentRequired(new Error('402')), false);
    assert.equal(isPaymentRequired({status: 402}), false);
  });

  void it('keeps another API error typed once ruled out', () => {
    const err = new CapsyraApiError(403, 'Forbidden');
    if (isPaymentRequired(err)) return assert.fail('a 403 is not a 402');
    assert.equal(err.status, 403);
  });
});
