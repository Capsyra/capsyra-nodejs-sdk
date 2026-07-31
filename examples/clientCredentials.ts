/**
 * Machine-to-machine login. `clientId`/`clientSecret` come from
 * `POST /user/oauth-clients`, created once by a human account (see
 * `README.md` → "Provisioning a client_credentials client").
 */
import {CapsyraClient} from '../src';

async function main() {
  const client = new CapsyraClient({
    baseUrl: process.env.CAPSYRA_BASE_URL!,
    auth: {
      grantType: 'client_credentials',
      clientId: process.env.CAPSYRA_CLIENT_ID!,
      clientSecret: process.env.CAPSYRA_CLIENT_SECRET!,
    },
  });

  // The access token is fetched lazily on the first call and refreshed
  // automatically once it's close to expiring — no explicit login() call needed.
  const capsules = await client.omniCapsules.list({page: {limit: 10, offset: 0}});
  console.log(`Found ${capsules.length} OmniCapsule(s)`);
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
