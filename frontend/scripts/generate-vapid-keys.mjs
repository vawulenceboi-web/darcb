import { generateKeyPairSync } from 'crypto';

function decodeBase64Url(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(normalized + padding, 'base64');
}

const { publicKey, privateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});

const publicJwk = publicKey.export({ format: 'jwk' });
const privateJwk = privateKey.export({ format: 'jwk' });

if (!publicJwk.x || !publicJwk.y || !privateJwk.d) {
  throw new Error('Failed to derive VAPID key components.');
}

const x = decodeBase64Url(publicJwk.x);
const y = decodeBase64Url(publicJwk.y);
const d = decodeBase64Url(privateJwk.d);

const publicRaw = Buffer.concat([Buffer.from([0x04]), x, y]).toString('base64url');
const privateRaw = d.toString('base64url');

console.log('Add these values to your .env file:');
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicRaw}`);
console.log(`VAPID_PRIVATE_KEY=${privateRaw}`);
console.log('VAPID_SUBJECT=mailto:ops@darcbugs.com');
