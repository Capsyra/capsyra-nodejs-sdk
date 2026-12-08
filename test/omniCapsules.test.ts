import {strict as assert} from 'node:assert';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {
  CapsyraApiError,
  CapsyraClient,
  OmniCapsule,
  OmniCapsuleType,
  Region,
  Retention,
} from '../src';

/** A capsule as GET /omnicapsule/{id} returns it. */
const storedCapsule: OmniCapsule = {
  id: 7,
  uid: 'capsule-7',
  name: 'Invoices 2026',
  description: 'Every invoice of 2026',
  capsuleId: 42,
  externalReference: 'INV-2026',
  owner: {id: 3, companyName: 'Acme'},
  type: OmniCapsuleType.DIGITAL,
  private: true,
  isClosed: false,
  doNotBill: false,
  policy: {
    region: Region.EU_BE,
    retention: 'P10Y',
    ttl: 315_360_000,
    replicas: [{order: 0, policy: {id: 5}}],
  },
};

interface SentRequest {
  method: string;
  url: string;
  body: unknown;
}

const realFetch = globalThis.fetch;
let sent: SentRequest[];
let reply: (request: SentRequest) => Response;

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
    const request: SentRequest = {
      method: init?.method ?? 'GET',
      url: String(input),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    sent.push(request);
    return reply(request);
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

void describe('omniCapsules.update', () => {
  /** GET answers `stored`; PUT answers the body it got, as the capsule now stored. */
  function replyWith(stored: OmniCapsule): void {
    reply = request =>
      jsonResponse(200, request.method === 'GET' ? stored : request.body);
  }

  void it('reads the capsule, then PUTs it back to /omnicapsule with the changes on top', async () => {
    replyWith(storedCapsule);

    const updated = await newClient().omniCapsules.update(7, {
      name: 'Invoices 2027',
      description: null,
      externalReference: null,
    });

    // The id travels in the body, as part of the capsule read.
    const sentBack = {
      ...storedCapsule,
      name: 'Invoices 2027',
      description: null,
      externalReference: null,
    };
    assert.deepEqual(sent, [
      {
        method: 'GET',
        url: 'https://api.example.test/api/omnicapsule/7',
        body: undefined,
      },
      {
        method: 'PUT',
        url: 'https://api.example.test/api/omnicapsule',
        body: sentBack,
      },
    ]);
    assert.deepEqual(updated, sentBack);
  });

  void it('keeps the value read for a field set to undefined', async () => {
    replyWith(storedCapsule);

    await newClient().omniCapsules.update(7, {
      description: undefined,
      externalReference: 'ref-1',
    });

    assert.deepEqual(sent[1].body, {
      ...storedCapsule,
      externalReference: 'ref-1',
    });
  });

  void it('takes only name, description and externalReference from a whole capsule', async () => {
    // Closed since the caller read storedCapsule. Its stale isClosed must not
    // win over the read: below ADMIN that answers 400, and for an ADMIN it
    // would reopen the capsule.
    replyWith({...storedCapsule, isClosed: true});

    await newClient().omniCapsules.update(7, {
      ...storedCapsule,
      name: 'Invoices 2027',
    });

    assert.deepEqual(sent[1].body, {
      ...storedCapsule,
      isClosed: true,
      name: 'Invoices 2027',
    });
  });

  void it('throws without a PUT when the capsule is missing or not visible', async () => {
    reply = () => jsonResponse(404, {message: 'OmniCapsule not found'});

    await assert.rejects(
      newClient().omniCapsules.update(7, {name: 'Renamed'}),
      {
        message: 'OmniCapsule 7 not found.',
      },
    );
    assert.deepEqual(
      sent.map(request => request.method),
      ['GET'],
    );
  });

  void it('passes on the API refusing a change', async () => {
    reply = request =>
      request.method === 'GET'
        ? jsonResponse(200, storedCapsule)
        : jsonResponse(400, {message: 'These fields cannot be changed: type'});

    await assert.rejects(
      newClient().omniCapsules.update(7, {name: 'Renamed'}),
      (err: unknown) => err instanceof CapsyraApiError && err.status === 400,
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

void describe('omniCapsules.get', () => {
  void it('returns the retention and ttl, which every capsule has', async () => {
    reply = () => jsonResponse(200, storedCapsule);

    const capsule = await newClient().omniCapsules.get(7);

    // Typed as always set: these lines don't compile if they become optional.
    const retention: Retention = capsule!.policy.retention;
    const ttl: number = capsule!.policy.ttl;
    assert.equal(retention, 'P10Y');
    assert.equal(ttl, 315_360_000);
  });
});

void describe('capsule ids', () => {
  const badIds = ['7/topup', '../user', 0, -1, 1.5, Number.NaN];
  const calls: Record<string, (id: number) => Promise<unknown>> = {
    get: id => newClient().omniCapsules.get(id),
    update: id => newClient().omniCapsules.update(id, {name: 'Renamed'}),
    deprecate: id => newClient().omniCapsules.deprecate(id),
    close: id => newClient().omniCapsules.close(id),
    reopen: id => newClient().omniCapsules.reopen(id),
  };

  for (const [method, call] of Object.entries(calls)) {
    void it(`${method} throws a TypeError for an id that isn't a positive integer, and sends nothing`, async () => {
      for (const id of badIds) {
        await assert.rejects(call(id as number), TypeError, `id ${id}`);
      }
      assert.deepEqual(sent, []);
    });
  }
});

void it('refuses at compile time the inputs the API answers 400 to', () => {
  // Never called: compiling the tests checks each @ts-expect-error below.
  const neverCalled = (client: CapsyraClient) => {
    const retentions: Retention[] = [
      'P10Y',
      'P18M',
      // @ts-expect-error not a period: no leading P
      '10Y',
      // @ts-expect-error days are not a retention
      'P10D',
      // @ts-expect-error not ISO 8601
      '5 years',
    ];
    return [
      retentions,
      // @ts-expect-error name is required on create
      client.omniCapsules.create({policy: {region: Region.EU_BE}}),
      // @ts-expect-error name can't be emptied
      client.omniCapsules.update(7, {name: null}),
      // @ts-expect-error below ADMIN, only name, description and externalReference can change
      client.omniCapsules.update(7, {policy: {retention: 'P10Y'}}),
    ];
  };
  assert.equal(typeof neverCalled, 'function');
});
