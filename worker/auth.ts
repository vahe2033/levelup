import { Problem } from './data';
export interface TelegramUser {
  id: number;
  language_code?: string;
  first_name?: string;
}
const encoder = new TextEncoder();
async function hmac(secret: Uint8Array, message: string) {
  const key = await crypto.subtle.importKey('raw', new Uint8Array(secret), {
    name: 'HMAC',
    hash: 'SHA-256'
  }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new Uint8Array(encoder.encode(message))));
}
export function equal(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
export async function telegramAuth(raw: string, token: string): Promise<TelegramUser> {
  if (!raw || raw.length > 10000 || !token) throw new Problem(401);
  const data = new URLSearchParams(raw);
  const pairs = [...data.entries()];
  if (new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Problem(401);
  const hash = data.get('hash'),
    auth = Number(data.get('auth_date')),
    now = Date.now() / 1000;
  if (!hash || !/^([a-f0-9]{64})$/.test(hash) || !Number.isInteger(auth) || auth < now - 86400 || auth > now + 60) throw new Problem(401);
  data.delete('hash');
  data.sort();
  const check = [...data].map(([key, value]) => key + '=' + value).join('\n');
  const signature = await hmac(await hmac(encoder.encode('WebAppData'), token), check);
  if (!equal(hash, Array.from(signature, b => b.toString(16).padStart(2, '0')).join(''))) throw new Problem(401);
  try {
    const user = JSON.parse(data.get('user') ?? 'null') as TelegramUser;
    if (!Number.isSafeInteger(user?.id) || user.id <= 0) throw new Error();
    return user;
  } catch {
    throw new Problem(401);
  }
}
