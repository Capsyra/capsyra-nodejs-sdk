import {writeFile} from 'node:fs/promises';
import {CapsyraClient, Region, Tags} from '../src';

async function main() {
  const client = new CapsyraClient({
    baseUrl: process.env.CAPSYRA_BASE_URL!,
    auth: {
      grantType: 'client_credentials',
      clientId: process.env.CAPSYRA_CLIENT_ID!,
      clientSecret: process.env.CAPSYRA_CLIENT_SECRET!,
    },
  });

  // Policies are account-specific configuration — discover valid references instead of guessing ids.
  const policies = await client.policies.list();
  const capsulePolicy = policies.find(p => !p.forReplica);
  const replicaPolicy = policies.find(p => p.forReplica);
  if (!capsulePolicy || !replicaPolicy) {
    throw new Error('No capsule-level / replica-level policy found on this account.');
  }

  const capsule = await client.omniCapsules.create({
    name: 'SDK example capsule',
    policy: {
      region: Region.EU_BE,
      retention: 'P1Y', // ISO 8601: 1 to 999 whole years or months; "P5Y" if left out
      policies: [{id: capsulePolicy.id}],
      replicas: [{policy: {id: replicaPolicy.id}}],
    },
  });
  console.log(`Created OmniCapsule ${capsule.id}`);

  // Upload — localHash is computed automatically; tags mix a bare label and a key:value pair.
  const [uploaded] = await client.files.upload(
    capsule.id!,
    [{filename: 'hello.txt', data: Buffer.from('Hello, Capsyra!')}],
    {tags: [Tags.label('draft'), 'env:prod']},
  );
  console.log(`Uploaded ${uploaded.fileKey} as version ${uploaded.versionId}`);

  // Filter files by key, tag, and a creation-date range (all applied client-side —
  // the API itself has no range-comparison or structured-tag query support).
  const recentDrafts = await client.files.listFlat(capsule.id!, {
    key: 'hello.txt',
    tags: ['env:prod'],
    createdAfter: Date.now() - 24 * 60 * 60 * 1000,
  });
  console.log(`${recentDrafts.length} matching file version(s)`);

  await client.files.addTags(capsule.id!, uploaded.versionId, ['reviewed']);

  const inOneMonth = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
  await client.files.updateExpiry(capsule.id!, uploaded.versionId, inOneMonth);

  // Download: request → poll until ready → fetch bytes, in one call.
  const downloaded = await client.files.downloadFile(capsule.id!, uploaded.versionId);
  await writeFile(downloaded.filename ?? 'downloaded.bin', downloaded.data);
  console.log(`Downloaded ${downloaded.data.length} bytes`);

  // Deprecate the file, then the whole capsule.
  await client.files.deprecate(capsule.id!, uploaded.versionId);
  await client.omniCapsules.deprecate(capsule.id!);
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
