import { isIP } from 'node:net';

/**
 * TRUST_PROXY is the number of proxies in front of the API, or their addresses.
 * "true" is refused: it would let anyone choose their own address and avoid the rate limits.
 */
export function trustProxySetting(value: unknown): false | number | string[] {
  const text = String(value ?? '').trim();
  if (!text || text === '0' || text === 'false') return false;
  if (/^[1-9]$/.test(text)) return Number(text);
  const entries = text.split(',').map((entry) => entry.trim());
  const isAddress = (entry: string) => {
    const [address, prefix, ...rest] = entry.split('/');
    const bits = { 0: -1, 4: 32, 6: 128 }[isIP(address)]!;
    return bits > 0 && !rest.length && (prefix === undefined || (/^\d+$/.test(prefix) && +prefix > 0 && +prefix <= bits));
  };
  if (entries.every((e) => ['loopback', 'linklocal', 'uniquelocal'].includes(e) || isAddress(e))) return entries;
  throw new Error('TRUST_PROXY must be a number of proxies from 1 to 9, or their IP addresses');
}

/** Fails startup early with a clear message when required settings are missing. */
export function validateEnv(env: Record<string, unknown>) {
  const problems: string[] = [];
  if (!env.DATABASE_URL) problems.push('DATABASE_URL is required');
  if (String(env.JWT_SECRET ?? '').length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  try {
    trustProxySetting(env.TRUST_PROXY);
  } catch (e) {
    problems.push((e as Error).message);
  }
  if (problems.length) throw new Error(`Check Back_End/.env: ${problems.join('; ')}`);
  return env;
}
