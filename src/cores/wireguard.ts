import type { PanelSettings } from '../shared/types';

export function generateWireGuardConf(
  settings: PanelSettings,
  mode: 'wg' | 'amnezia',
): string {
  const account = settings.warp.primaryAccount;
  if (!account) {
    throw new Error('WARP primary account is not configured. Generate a WARP account first.');
  }

  const endpoints =
    settings.warp.endpoints.length > 0 ? settings.warp.endpoints : ['162.159.192.1:2408'];
  const primaryEndpoint = endpoints[0];
  const pro = settings.warp.pro;

  const lines: string[] = [
    `# ${settings.profileTitle} - ${mode === 'amnezia' ? 'AmneziaWG (WARP Pro)' : 'WireGuard (WARP)'}`,
    `# Reserved bytes: [${account.reserved.join(', ')}]`,
    '',
    '[Interface]',
    `PrivateKey = ${account.privateKey}`,
    `Address = ${account.ipv4.replace(/\/\d+$/, '')}/32, ${account.ipv6.replace(/\/\d+$/, '')}/128`,
    `DNS = ${settings.dns.localDns || '1.1.1.1'}, 1.1.1.1`,
    `MTU = ${account.mtu || 1280}`,
  ];

  if (mode === 'amnezia') {
    lines.push(
      `Jc = ${pro.jc}`,
      `Jmin = ${pro.jmin}`,
      `Jmax = ${pro.jmax}`,
      `S1 = ${pro.s1}`,
      `S2 = ${pro.s2}`,
      `H1 = ${pro.h1}`,
      `H2 = ${pro.h2}`,
      `H3 = ${pro.h3}`,
      `H4 = ${pro.h4}`,
    );
  }

  lines.push(
    '',
    '[Peer]',
    `PublicKey = ${account.peerPublicKey}`,
    'AllowedIPs = 0.0.0.0/0, ::/0',
    `Endpoint = ${primaryEndpoint}`,
    'PersistentKeepalive = 25',
  );

  if (settings.warp.wowEnabled && settings.warp.secondaryAccount) {
    const sec = settings.warp.secondaryAccount;
    const secEndpoint = endpoints[1] || primaryEndpoint;
    lines.push(
      '',
      '# --- WARP-on-WARP (Secondary Hop) ---',
      '# Use this secondary tunnel routed over the primary interface for double-hop WARP:',
      `# [Interface]`,
      `# PrivateKey = ${sec.privateKey}`,
      `# Address = ${sec.ipv4.replace(/\/\d+$/, '')}/32, ${sec.ipv6.replace(/\/\d+$/, '')}/128`,
      `# MTU = ${sec.mtu || 1280}`,
      `# Reserved = [${sec.reserved.join(', ')}]`,
      `# [Peer]`,
      `# PublicKey = ${sec.peerPublicKey}`,
      `# AllowedIPs = 0.0.0.0/0, ::/0`,
      `# Endpoint = ${secEndpoint}`,
      `# PersistentKeepalive = 25`,
    );
  }

  return `${lines.join('\n')}\n`;
}
