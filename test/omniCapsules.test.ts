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
  externalReference: null,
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
      externalReference: null,
    });

    assert.deepEqual(sent, [
      {
        method: 'PUT',
        url: 'https://api.example.test/api/omnicapsule/7',
        body: {
          name: 'Invoices 2027',
          description: null,
          externalReference: null,
        },
      },
    ]);
    assert.deepEqual(updated, {id: 7, name: 'Invoices 2027'});
  });

  void it('sends only name, description and externalReference when given a whole capsule', async () => {
    // Compiles, as UpdateOmniCapsuleInput has only optional fields. Sent as is,
    // it would answer 400 below ADMIN, and for an ADMIN write back isClosed,
    // private and the rest as read here.
    await newClient().omniCapsules.update(7, {
      ...storedCapsule,
      name: 'Invoices 2027',
    });

    assert.deepEqual(sent[0].body, {
      name: 'Invoices 2027',
      description: 'Every invoice of 2026',
      externalReference: null,
    });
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
