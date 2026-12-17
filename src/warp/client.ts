import { DEFAULT_WARP_PEER_PUBLIC_KEY } from '../shared/constants';
import { generateRandomUuid } from '../shared/defaults';
import type { WarpAccount } from '../shared/types';
import { generateWireGuardKeyPair, parseClientIdToReserved } from './keygen';

const WARP_REG_URL = 'https://api.cloudflareclient.com/v0a2158/reg';

interface WarpApiResponse {
  id?: string;
  config?: {
    client_id?: string;
    peers?: Array<{
      public_key?: string;
    }>;
    interface?: {
      addresses?: {
        v4?: string;
        v6?: string;
      };
    };
  };
}

export async function registerWarpAccount(
  fetchFn: typeof fetch = fetch,
): Promise<WarpAccount> {
  const { privateKey, publicKey } = generateWireGuardKeyPair();
  const tos = new Date().toISOString();

  const response = await fetchFn(WARP_REG_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'User-Agent': 'okhttp/3.12.1',
      'CF-Client-Version': 'a-6.11-2223',
    },
    body: JSON.stringify({
      key: publicKey,
      install_id: '',
      fcm_token: '',
      tos,
      model: 'PC',
      serial_number: '',
      locale: 'en_US',
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Cloudflare WARP registration failed (HTTP ${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`,
    );
  }

  const payload = (await response.json()) as WarpApiResponse;
  const clientId = payload.config?.client_id || '';
  const peerPublicKey =
    payload.config?.peers?.[0]?.public_key || DEFAULT_WARP_PEER_PUBLIC_KEY;
  const ipv4 = payload.config?.interface?.addresses?.v4 || '172.16.0.2';
  const ipv6 =
    payload.config?.interface?.addresses?.v6 || '2606:4700:110:8a36:df92:102a:9602:fa18';

  return {
    id: payload.id || generateRandomUuid(),
    privateKey,
    publicKey,
    peerPublicKey,
    ipv4,
    ipv6,
    reserved: parseClientIdToReserved(clientId),
    clientId,
    mtu: 1280,
    createdAt: new Date().toISOString(),
  };
}
