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
  name: 'Invoices 2026', // required
  policy: {
    region: Region.EU_BE,
    retention: 'P10Y', // "P5Y" if left out
    policies: [{id: capsuleLevelPolicy.id}],
    replicas: [{policy: {id: replicaLevelPolicy.id}}],
  },
});

await client.omniCapsules.list({filter: {name: 'Invoices'}, orderBy: '-createdDate'});
await client.omniCapsules.get(capsule.id!); // null if not found (or not visible to you)
await client.omniCapsules.update(capsule.id!, {description: 'Updated', externalReference: null});
await client.omniCapsules.deprecate(capsule.id!); // closes it AND expires every file in it
await client.omniCapsules.close(capsule.id!);
await client.omniCapsules.reopen(capsule.id!);
```

- `name` is required and can't be empty.
- `policy` requires at least one replica — the API silently duplicates a
  single replica into two, so ask for exactly the redundancy you want up front.
- `policy.retention` is how long files in the capsule are kept: an ISO 8601
  period of 1 to 999 whole years or months (`"P10Y"`, `"P18M"`), `"P5Y"` when
  left out. The older `policy.ttl` (seconds) still works but is only accepted
  in whole months of 2,628,000 s (a year is 31,536,000 s); when both are sent,
  `retention` wins.
- `update()` reads the capsule and sends it back to `PUT /omnicapsule` with
  your changes on top. The API skips fields sent back unchanged, so only what
  you pass changes: a field left out keeps its value, `null` clears
  `description` or `externalReference`, and `name` can't be emptied. It takes
  only `name`, `description` and `externalReference` from what you pass, the
  fields a caller below ADMIN may change, even from a whole capsule. The SDK
  has no typed way to change the other fields an ADMIN may change.
- A field someone else changes between `update()`'s read and write is sent
  back with the value read, so it counts as a change: below ADMIN the API
  answers 400, and for an ADMIN it writes that value back.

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

On a private capsule, *human* sessions need a 2FA code from the user's
authenticator app, account owners too; only Capsyra admins don't. Pass
`{otpToken: '...'}` as the third argument of `downloadFile()` or
`requestDownload()`. `client_credentials` (M2M) callers, public capsules and
DPP capsules, private ones too, need none.

- The code is sent only when the download is requested. Polling and
  `download()` never need one.
- Every `requestDownload()` or `downloadFile()` call needs a valid code.
- `downloadFile()` gives up after 60 seconds by default, and calling it again
  needs a new code. For a large file, raise `timeoutMs`, or call
  `requestDownload()` and then `download(request.id)` once it is `ready`.
- A refused code is a `CapsyraApiError` whose `code` says why: `OTP_REQUIRED`
  (none sent) or `OTP_INVALID` (wrong or expired), both 401.
  `isOtpRefused(err)` checks for these two. A lost login is a 401 without a
  `code`, and `OTP_NOT_CONFIGURED` (403) means the user has no 2FA set up.
- An API from before this check ignores the code.

```ts
import {isOtpRefused} from 'capsyra-nodejs-sdk';

try {
  await client.files.downloadFile(capsule.id!, version.versionId, {otpToken});
} catch (err) {
  if (!isOtpRefused(err)) throw err;
  // Ask the user for a new code.
}
```

A download request is single-use: once downloaded, its state moves to
`downloaded` and a fresh `requestDownload()` call is needed to download the
same file version again.

### Not paid yet

A billable file version can't be downloaded until it is paid, not by the user
who uploaded it either; only Capsyra admins can. Until then
`requestDownload()`, `download()` and `downloadFile()` throw a
`CapsyraApiError` with status 402; `isPaymentRequired(err)` checks for it. So
an integration can't upload a file and download it again right away. A DPP
passport is never held back.

To know before trying, read `downloadAvailable` on the versions that
`list()`, `listFlat()` and `get()` return. It is `false` without download
access, once the version has expired, or while it waits for payment for you.
An API from before this check leaves it out, so treat `undefined` as unknown.

```ts
import {isPaymentRequired} from 'capsyra-nodejs-sdk';

try {
  await client.files.downloadFile(capsule.id!, version.versionId);
} catch (err) {
  if (!isPaymentRequired(err)) throw err;
  // Not paid yet: try again once it is.
}
```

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

## Upgrading from 0.1

0.2.0 has breaking changes:

- `omniCapsules.update(id, changes)` still reads the capsule and sends it
  back to `PUT /omnicapsule`, but takes only `name`, `description` and
  `externalReference` from `changes`. Before, every field in `changes`
  overwrote the one read.
- `CreateOmniCapsuleInput.name` is required.
- `description` and `externalReference` can be `null`, on a capsule and in
  `update()`.
- `policy.retention` is new and preferred over `policy.ttl`. It is typed
  `Retention` (`"P10Y"`, `"P18M"`), so a plain `string` needs checking or a
  cast. A capsule's `policy` is now `OmniCapsulePolicy`, in which `retention`
  and `ttl` are always set.
- `omniCapsules.get`, `update`, `deprecate`, `close` and `reopen` throw a
  `TypeError` for an id that isn't a positive integer, before sending
  anything.

## Building from source

```bash
npm install
npm run compile   # tsc -> dist/
npm run lint
npm test          # cleans, compiles, then runs the test files named in package.json
```

`npm test` names each compiled test file rather than a glob or directory: a
glob needs Node 21, and a directory makes Node 22 also run the emitted `.d.ts`
files. Add a new test file to the `test` script.
