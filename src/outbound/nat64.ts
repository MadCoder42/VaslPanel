import { DEFAULT_DOH_UPSTREAM } from '../shared/constants';
import { isValidIPv4 } from '../shared/validators';

function compressIpv6Hextets(hextets: number[]): string {
  const hex = hextets.map((h) => h.toString(16));

  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < 8; i++) {
    if (hextets[i] === 0) {
      if (curStart === -1) curStart = i;
      curLen++;
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  if (bestLen < 2) {
    return hex.join(':');
  }

  const left = hex.slice(0, bestStart).join(':');
  const right = hex.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

function parseNat64PrefixHextets(prefix: string): number[] {
  const cleaned = prefix
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/\/\d+$/, '');

  if (!cleaned || !cleaned.includes(':')) {
    throw new Error(`Invalid NAT64 IPv6 prefix: ${prefix}`);
  }

  const doubleColonParts = cleaned.split('::');
  if (doubleColonParts.length > 2) {
    throw new Error(`Invalid NAT64 IPv6 prefix (multiple "::"): ${prefix}`);
  }

  let groups: string[];
  if (doubleColonParts.length === 2) {
    const left = doubleColonParts[0] ? doubleColonParts[0].split(':').filter(Boolean) : [];
    const right = doubleColonParts[1] ? doubleColonParts[1].split(':').filter(Boolean) : [];
    const missing = 6 - (left.length + right.length);
    if (missing < 0) {
      throw new Error(`NAT64 prefix exceeds 96 bits: ${prefix}`);
    }
    groups = [...left, ...new Array<string>(missing).fill('0'), ...right];
  } else {
    const rawParts = cleaned.split(':').filter(Boolean);
    if (rawParts.length > 6) {
      throw new Error(`NAT64 prefix exceeds 96 bits: ${prefix}`);
    }
    groups = [...rawParts, ...new Array<string>(6 - rawParts.length).fill('0')];
  }

  return groups.map((part) => {
    const num = parseInt(part, 16);
    if (Number.isNaN(num) || num < 0 || num > 0xffff) {
      throw new Error(`Invalid hex group "${part}" in NAT64 prefix: ${prefix}`);
    }
    return num;
  });
}

export function ipv4ToNat64(ipv4: string, prefix: string): string {
  const trimmedIp = ipv4.trim();
  if (!isValidIPv4(trimmedIp)) {
    throw new Error(`Invalid IPv4 address for NAT64 conversion: ${ipv4}`);
  }

  const octets = trimmedIp.split('.').map((part) => Number(part));
  const hi = (octets[0] << 8) | octets[1];
  const lo = (octets[2] << 8) | octets[3];

  const prefixHextets = parseNat64PrefixHextets(prefix);
  const fullHextets = [...prefixHextets, hi, lo];

  return compressIpv6Hextets(fullHextets);
}

interface DohJsonResponse {
  Status?: number;
  Answer?: Array<{ type: number; data: string }>;
}

export async function resolveHostToNat64(
  host: string,
  prefix: string,
  dohUpstream: string = DEFAULT_DOH_UPSTREAM,
): Promise<string | null> {
  const trimmed = host.trim().replace(/^\[|\]$/g, '');
  if (isValidIPv4(trimmed)) {
    return ipv4ToNat64(trimmed, prefix);
  }
  // Already IPv6
  if (trimmed.includes(':')) {
    return trimmed;
  }

  try {
    const url = new URL(dohUpstream);
    url.searchParams.set('name', trimmed);
    url.searchParams.set('type', 'A');

    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/dns-json' },
    });
    if (!res.ok) return null;

    const json = (await res.json()) as DohJsonResponse;
    const answer = json.Answer?.find((rec) => rec.type === 1 && isValidIPv4(rec.data));
    if (!answer) return null;

    return ipv4ToNat64(answer.data, prefix);
  } catch {
    return null;
  }
}
