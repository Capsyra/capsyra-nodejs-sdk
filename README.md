# capsyra-nodejs-sdk

Node.js / TypeScript SDK for the [Capsyra](https://capsyra.com) REST API — a
long-term secure digital preservation platform built around encrypted
containers called **OmniCapsules**.

Covers:

- Login via OAuth2 `authorization_code` (human/browser) or `client_credentials` (machine-to-machine)
- Creating and reading OmniCapsules, with client-side filtering by file key, tags, and time
- Requesting file downloads and downloading the decrypted bytes
- Uploading files with automatic local-hash integrity checks and simple tag helpers (`label` / `label:value`)
- Extending file expiry dates
- Deprecating files and OmniCapsules

No runtime dependencies — built on Node 18+'s native `fetch`/`FormData`/`Blob`.

## Install

```bash
npm install capsyra-nodejs-sdk
```

## Quick start

### Machine-to-machine (`client_credentials`)

```ts
import {CapsyraClient} from 'capsyra-nodejs-sdk';

const client = new CapsyraClient({
  baseUrl: 'https://api.capsyra.com',
  auth: {
    grantType: 'client_credentials',
    clientId: process.env.CAPSYRA_CLIENT_ID!,
    clientSecret: process.env.CAPSYRA_CLIENT_SECRET!,
  },
});

const capsules = await client.omniCapsules.list();
```

The access token is fetched lazily on the first API call and refreshed
automatically whenever it's close to expiring — there's no explicit `login()`
step to call.

### Human login (`authorization_code`)

```ts
import {CapsyraClient} from 'capsyra-nodejs-sdk';

const client = new CapsyraClient({
  baseUrl: 'https://api.capsyra.com',
  auth: {
    grantType: 'authorization_code',
    clientId: process.env.CAPSYRA_CLIENT_ID!,
    redirectUri: 'http://localhost:4000/callback',
  },
  onTokenChange: tokens => saveTokensSomewhere(tokens), // persist for next run
});

// 1. Send the user here — /auth requires an authenticated browser session on the API host.
const url = client.auth.getAuthorizationUrl({state: 'xyz'});

// 2. After the redirect back to redirectUri?code=...&state=xyz, exchange the code:
await client.auth.loginWithCode(code);
```

To resume a previous session without logging in again:

```ts
const client = new CapsyraClient({
  baseUrl: 'https://api.capsyra.com',
  auth: {grantType: 'token', accessToken, refreshToken, expiresAt},
});
```

See [`examples/`](examples) for complete, runnable versions of both flows plus
a full upload → filter → tag → expiry → download → deprecate walkthrough.

### Provisioning a `client_credentials` client

A `client_id`/`client_secret` pair is created by an already-logged-in human
user (e.g. via the `authorization_code` flow above), not invented up front:

```ts
const created = await client.users.oauthClients.create({
  allowedUrls: ['http://localhost:4000/callback'],
});
console.log(created.clientId, created.clientSecret); // clientSecret is shown exactly once
```

Non-admin human sessions need a `X-OTP-Token` (from the user's authenticator
app) for this call — pass it as `{otpToken: '123456'}` in a second argument.
**`client_credentials` (M2M) tokens can never call this** — they get a hard
403, OTP or not: provisioning new credentials always requires an interactive,
2FA-verified session.

## OmniCapsules

```ts
// Policies are account-specific configuration — discover valid references, don't invent ids.
const policies = await client.policies.list();

const capsule = await client.omniCapsules.create({
  name: 'Invoices 2026',
  policy: {
    region: Region.EU_BE,
    ttl: 60 * 60 * 24 * 365,
    policies: [{id: capsuleLevelPolicy.id}],
    replicas: [{policy: {id: replicaLevelPolicy.id}}],
  },
});

await client.omniCapsules.list({filter: {name: 'Invoices'}, orderBy: '-createdDate'});
await client.omniCapsules.get(capsule.id!); // null if not found (or not visible to you)
await client.omniCapsules.update(capsule.id!, {description: 'Updated'});
await client.omniCapsules.deprecate(capsule.id!); // closes it AND expires every file in it
await client.omniCapsules.close(capsule.id!);
await client.omniCapsules.reopen(capsule.id!);
```

`policy` requires at least one replica — the API silently duplicates a single
replica into two, so ask for exactly the redundancy you want up front.

## Files: upload, list, filter, tags, expiry, deprecate

### Upload

```ts
const [version] = await client.files.upload(
  capsule.id!,
  [{filename: 'invoice.pdf', data: fileBuffer}], // or `data: '/path/to/invoice.pdf'`
  {tags: [Tags.label('draft'), 'env:prod']}, // "draft" and "env:prod" shorthands
);
```

- Up to 10 files per call (an API-enforced limit).
- `localHash` (sha256) is computed automatically from each file's plaintext
  bytes unless you supply one yourself or pass `skipLocalHash: true`. The
  server recomputes and verifies it, rejecting the upload on any mismatch —
  this is a transport-integrity check, not client-side encryption. **Files are
  encrypted entirely server-side over TLS; the SDK does not need to encrypt
  anything itself.**
- Tags apply to the whole upload call, not per-file (the API has no per-file
  tag field for multi-file uploads).

### Listing and filtering

The backend's own filter engine only supports equality/substring matches and
has no date-range or structured-tag query support, so `listFlat` fetches and
then applies exact key, tag, and time-range filtering client-side:

```ts
const files = await client.files.listFlat(capsule.id!, {
  key: 'invoice.pdf',
  tags: ['env:prod', 'reviewed'], // AND — must have all of these
  createdAfter: Date.now() - 7 * 24 * 60 * 60 * 1000,
  createdBefore: Date.now(),
});

// Raw grouped-by-key response, if you need it as-is:
const grouped = await client.files.list(capsule.id!);

await client.files.get(capsule.id!, version.versionId); // null if not found
```

### Tags

```ts
await client.files.updateTags(capsule.id!, version.versionId, ['env:staging']); // full replace
await client.files.addTags(capsule.id!, version.versionId, ['reviewed']); // additive
await client.files.removeTags(capsule.id!, version.versionId, ['draft']); // subtractive
```

`updateTags` mirrors the API exactly (full replacement); `addTags`/`removeTags`
are SDK-side conveniences built on top of it, since there's no partial-update
endpoint.

### Expiry

```ts
await client.files.updateExpiry(capsule.id!, version.versionId, new Date('2027-01-01'));
```

Expiry can only ever be **extended** — the new date must be strictly later
than both "now" and the file's current expiry. Non-admin *human* sessions need
`{otpToken: '...'}` as a third argument; `client_credentials` (M2M) callers
skip the OTP check entirely, with or without this option.

### Deprecate

```ts
await client.files.deprecate(capsule.id!, version.versionId); // sets expiry to now (soft delete)
await client.omniCapsules.deprecate(capsule.id!); // deprecates every file in the capsule, and closes it
```

Both need `{otpToken: '...'}` for non-admin human sessions;
`client_credentials` (M2M) callers skip the OTP check entirely.

## Downloading a file

```ts
// One call: request → poll until ready → fetch bytes.
const {data, filename, contentType} = await client.files.downloadFile(capsule.id!, version.versionId);

// Or drive it yourself:
const {request} = await client.files.requestDownload(capsule.id!, version.versionId);
// ... poll client.downloadRequests.get(request.id) until state === 'ready' ...
const file = await client.files.download(request.id);
```

A download request is single-use: once downloaded, its state moves to
`downloaded` and a fresh `requestDownload()` call is needed to download the
same file version again.

## Known backend quirks worth knowing about

- `/auth` and `/token` are mounted at the API host root, not under `/api` —
  the SDK handles this automatically, it's only relevant if you're
  constructing URLs yourself.
- OAuth `read`/`write` scopes are declared in the API but not enforced
  anywhere server-side — access is actually governed by role and per-capsule
  permissions instead.
- There is no `POST /downloadrequest`; a download request can only be created
  (or reused, if one is already in flight) via `files.requestDownload()`.
- `GET /omnicapsule/{id}` returning 404 doesn't distinguish "doesn't exist"
  from "exists but you can't see it" — both cases resolve to `null` here.
- `PUT /omnicapsule` persists the request body verbatim for ACCOUNT_OWNER+
  callers (a body without `policy.replicas` is rejected outright), but only
  applies `name`/`description`/`externalReference` on top of the stored item
  for lower roles. `omniCapsules.update()` works around this by always
  fetching the current object first and sending it back with your changes
  merged in — verified against both code paths.
- `GET /omnicapsule/{id}/files/{versionId}` does not actually filter
  server-side despite the path segment — it returns every file version in the
  capsule, in no guaranteed order. `files.get()` searches the full response
  for the matching `versionId` rather than assuming it's the only (or first)
  entry — confirmed necessary by testing, not a hypothetical.
- `GET /omnicapsule?count=1` (i.e. `omniCapsules.count()`) currently throws a
  500 in the backend (`items.filter is not a function`) — the controller
  doesn't handle the count-mode response shape for this endpoint. This is a
  backend bug, not something the SDK can work around; `files.list()`'s count
  mode is unaffected.
- OTP requirements differ by grant type, not just by role: `files.deprecate`,
  `files.updateExpiry`, and `omniCapsules.deprecate` skip the OTP check
  entirely for `client_credentials` callers (only human sessions below ADMIN
  need `otpToken`), while `users.oauthClients.create`/`delete` hard-block
  `client_credentials` callers outright (403) regardless of `otpToken` —
  provisioning credentials always requires an interactive 2FA session.

## Building from source

```bash
npm install
npm run compile   # tsc -> dist/
npm run lint
```
