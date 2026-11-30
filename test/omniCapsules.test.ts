import {strict as assert} from 'node:assert';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {CapsyraApiError, CapsyraClient, Region} from '../src';

interface SentRequest {
  method: string;
  url: string;
  body: unknown;
}

const realFetch = globalThis.fetch;
let sent: SentRequest[];
let reply: () => Response;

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
  sent = [];
  reply = () => jsonResponse(200, {id: 7});
  globalThis.fetch = async (input, init) => {
    sent.push({
      method: init?.method ?? 'GET',
      url: String(input),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return reply();
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

void describe('omniCapsules.update', () => {
  void it('PUTs only the changes to /omnicapsule/{id}, without reading the capsule first', async () => {
    reply = () => jsonResponse(200, {id: 7, name: 'Invoices 2027'});

    const updated = await newClient().omniCapsules.update(7, {
      name: 'Invoices 2027',
      description: null,
    });

    assert.deepEqual(sent, [
      {
        method: 'PUT',
        url: 'https://api.example.test/api/omnicapsule/7',
        body: {name: 'Invoices 2027', description: null},
      },
    ]);
    assert.deepEqual(updated, {id: 7, name: 'Invoices 2027'});
  });

  void it('leaves a field set to undefined out of the body, so it keeps its value', async () => {
    await newClient().omniCapsules.update(7, {
      description: undefined,
      externalReference: 'ref-1',
    });

    assert.deepEqual(sent[0].body, {externalReference: 'ref-1'});
  });

  void it('throws a 404 CapsyraApiError for a capsule the caller cannot see', async () => {
    reply = () => jsonResponse(404, {message: 'OmniCapsule not found'});

    await assert.rejects(
      newClient().omniCapsules.update(7, {name: 'Renamed'}),
      (err: unknown) =>
        err instanceof CapsyraApiError &&
        err.status === 404 &&
        err.message === 'OmniCapsule not found',
    );
  });
});

void describe('omniCapsules.create', () => {
  void it('POSTs the name and the retention', async () => {
    await newClient().omniCapsules.create({
      name: 'Invoices 2026',
      policy: {
        region: Region.EU_BE,
        retention: 'P10Y',
        replicas: [{policy: {id: 3}}],
      },
    });

    assert.deepEqual(sent, [
      {
        method: 'POST',
        url: 'https://api.example.test/api/omnicapsule',
        body: {
          name: 'Invoices 2026',
          policy: {
            region: Region.EU_BE,
            retention: 'P10Y',
            replicas: [{policy: {id: 3}}],
          },
        },
      },
    ]);
  });
});

void it('refuses at compile time the inputs the API answers 400 to', () => {
  // Never called: compiling the tests checks each @ts-expect-error below.
  const neverCalled = (client: CapsyraClient) => [
    // @ts-expect-error name is required on create
    client.omniCapsules.create({policy: {region: Region.EU_BE}}),
    // @ts-expect-error name can't be emptied
    client.omniCapsules.update(7, {name: null}),
    // @ts-expect-error below ADMIN, only name, description and externalReference can change
    client.omniCapsules.update(7, {policy: {retention: 'P10Y'}}),
  ];
  assert.equal(typeof neverCalled, 'function');
});
