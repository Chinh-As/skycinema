import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Generate a new pair per environment. Never commit or print the private key.
const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const file = resolve('.env.service-auth.local');
writeFileSync(
  file,
  [
    'SERVICE_AUTH_MODE=ed25519',
    `SERVICE_TOKEN_PRIVATE_KEY=${JSON.stringify(privateKey)}`,
    `SERVICE_TOKEN_PUBLIC_KEY=${JSON.stringify(publicKey)}`,
    '',
  ].join('\n'),
  { flag: 'wx', mode: 0o600 },
);
console.log(
  'Created .env.service-auth.local. Private key belongs only on Core; distribute only the public key to Payment/Notification. Existing files are never overwritten.',
);
