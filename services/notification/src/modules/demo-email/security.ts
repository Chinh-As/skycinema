import {
  createHash,
  timingSafeEqual,
  randomBytes,
  createCipheriv,
} from 'node:crypto';
export function matchesApiKey(actual: string | undefined, expected: string) {
  if (!actual || !expected) return false;
  return timingSafeEqual(
    createHash('sha256').update(actual).digest(),
    createHash('sha256').update(expected).digest(),
  );
}
export function requestHash(email: string, fullName: string) {
  return createHash('sha256')
    .update(JSON.stringify({ email, fullName }))
    .digest('hex');
}
export function sealPayload(data: unknown, keyHex: string) {
  if (!/^[a-f0-9]{64}$/i.test(keyHex)) throw Error('Invalid encryption key');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(data), 'utf8'),
    cipher.final(),
  ]);
  return JSON.stringify({
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  });
}
