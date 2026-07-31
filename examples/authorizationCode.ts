/**
 * Human-facing login. `/auth` requires an authenticated browser session on
 * the API host — this example opens that URL, spins up a tiny local server
 * to catch the redirect, then exchanges the returned `code` for tokens.
 */
import {createServer} from 'node:http';
import {CapsyraClient} from '../src';

const REDIRECT_URI = 'http://localhost:4000/callback';

async function waitForCode(): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', REDIRECT_URI);
      const code = url.searchParams.get('code');
      res.end(code ? 'Login successful — you can close this tab.' : 'Missing code param.');
      server.close();
      code ? resolve(code) : reject(new Error('Redirect did not include a code param.'));
    });
    server.listen(4000);
  });
}

async function main() {
  const client = new CapsyraClient({
    baseUrl: process.env.CAPSYRA_BASE_URL!,
    auth: {
      grantType: 'authorization_code',
      clientId: process.env.CAPSYRA_CLIENT_ID!,
      redirectUri: REDIRECT_URI,
    },
    onTokenChange: tokens => {
      // Persist these somewhere durable so future runs can skip the browser step.
      console.log('Tokens updated, expires at', new Date(tokens.expiresAt).toISOString());
    },
  });

  console.log('Open this URL to log in:');
  console.log(client.auth.getAuthorizationUrl({state: 'example'}));

  const code = await waitForCode();
  await client.auth.loginWithCode(code);

  const me = await client.users.getCurrentUser();
  console.log(`Logged in as ${me.name} <${me.email}>`);
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
