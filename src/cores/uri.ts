import { bytesToBase64 } from '../auth/crypto';
import type { PanelSettings } from '../shared/types';

const textEncoder = new TextEncoder();

export interface GeneratedNodeEndpoint {
  id: string;
  protocol: 'vless' | 'trojan';
  address: string;
  port: number;
  tls: boolean;
  host: string;
  sni: string;
  wsPath: string;
  wsPathWithEd: string;
  label: string;
}

export function formatEffectiveWsPath(wsPath: string, earlyData: number): string {
  const base = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  if (earlyData > 0) {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}ed=${earlyData}`;
  }
  return base;
}

export function formatUriHost(address: string): string {
  const clean = address.trim().replace(/^\[|\]$/g, '');
  return clean.includes(':') ? `[${clean}]` : clean;
}

export function buildNodeEndpoints(
  settings: PanelSettings,
  workerHost: string,
): GeneratedNodeEndpoint[] {
  const rawTargets: string[] = [];
  for (const ip of settings.cleanIPs) {
    const t = ip.trim();
    if (t && !rawTargets.includes(t)) rawTargets.push(t);
  }
  for (const domain of settings.cleanDomains) {
    const t = domain.trim();
    if (t && !rawTargets.includes(t)) rawTargets.push(t);
  }
  if (rawTargets.length === 0) {
    rawTargets.push(workerHost);
  }

  const wsPath = settings.wsPath.startsWith('/') ? settings.wsPath : `/${settings.wsPath}`;
  const wsPathWithEd = formatEffectiveWsPath(wsPath, settings.earlyData);

  const protocols: Array<'vless' | 'trojan'> = [];
  if (settings.vlessEnabled) protocols.push('vless');
  if (settings.trojanEnabled) protocols.push('trojan');
  if (protocols.length === 0) protocols.push('vless');

  const ports: Array<{ port: number; tls: boolean }> = [];
  for (const port of settings.tlsPorts) {
    ports.push({ port, tls: true });
  }
  if (settings.enableNonTls) {
    for (const port of settings.nonTlsPorts) {
      ports.push({ port, tls: false });
    }
  }
  if (ports.length === 0) {
    ports.push({ port: 443, tls: true });
  }

  const endpoints: GeneratedNodeEndpoint[] = [];
  let idx = 1;

  for (const protocol of protocols) {
    for (const target of rawTargets) {
      const cleanAddress = target.replace(/^\[|\]$/g, '');
      for (const { port, tls } of ports) {
        const protoLabel = protocol.toUpperCase();
        const modeLabel = tls ? 'TLS' : 'WS';
        const label = `${settings.profileTitle} | ${protoLabel} ${cleanAddress}:${port} ${modeLabel}`;
        endpoints.push({
          id: `proxy-${idx++}`,
          protocol,
          address: cleanAddress,
          port,
          tls,
          host: workerHost,
          sni: workerHost,
          wsPath,
          wsPathWithEd,
          label,
        });
      }
    }
  }

  return endpoints;
}

export function generateNormalUris(settings: PanelSettings, host: string): string[] {
  const endpoints = buildNodeEndpoints(settings, host);
  const uris: string[] = [];

  for (const node of endpoints) {
    const uriHost = formatUriHost(node.address);
    const params = new URLSearchParams();
    params.set('type', 'ws');
    params.set('host', node.host);
    params.set('path', node.wsPathWithEd);

    if (node.protocol === 'vless') {
      params.set('encryption', 'none');
    }

    if (node.tls) {
      params.set('security', 'tls');
      params.set('sni', node.sni);
      params.set('fp', settings.fingerprint);
      if (settings.alpn.length > 0) {
        params.set('alpn', settings.alpn.join(','));
      }
      if (settings.allowInsecure) {
        params.set('allowInsecure', '1');
      }
    } else {
      params.set('security', 'none');
    }

    const credential =
      node.protocol === 'vless'
        ? encodeURIComponent(settings.uuid)
        : encodeURIComponent(settings.trojanPassword);

    const remark = encodeURIComponent(node.label);
    uris.push(`${node.protocol}://${credential}@${uriHost}:${node.port}?${params.toString()}#${remark}`);
  }

  return uris;
}

export function generateNormalBase64(settings: PanelSettings, host: string): string {
  const uris = generateNormalUris(settings, host);
  return bytesToBase64(textEncoder.encode(uris.join('\n')));
}
