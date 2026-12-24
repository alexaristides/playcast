import os from 'node:os';
import QRCode from 'qrcode';
import type { ServerNetworkInfo } from '../shared/types.js';

const VIRTUAL_ADAPTER_PATTERN = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Docker|Tailscale|ZeroTier|Bluetooth/i;

export function detectLanIp(): string {
  const nets = os.networkInterfaces();
  const candidates: Array<{ address: string; priority: number }> = [];

  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue;

      let priority = 10;
      if (VIRTUAL_ADAPTER_PATTERN.test(name)) priority -= 8;
      if (/Wi-Fi|WiFi|WLAN|Ethernet|en0|eth0/i.test(name)) priority += 5;
      if (addr.address.startsWith('192.168.')) priority += 4;
      else if (addr.address.startsWith('10.')) priority += 3;
      else if (addr.address.startsWith('172.')) priority += 1;

      candidates.push({ address: addr.address, priority });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates[0]?.address ?? 'localhost';
}

export function getNetworkInfo(port: number): ServerNetworkInfo {
  const lanIp = detectLanIp();
  const publicUrl = process.env.PUBLIC_URL?.trim().replace(/\/+$/, '');
  const isHttps = Boolean(publicUrl?.startsWith('https://'));
  const joinBaseUrl = publicUrl || `http://${lanIp}:${port}`;

  return {
    port,
    lanIp,
    joinBaseUrl,
    isHttps,
  };
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 380,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

export async function generateQrTerminal(url: string): Promise<string> {
  try {
    return await QRCode.toString(url, { type: 'terminal', small: true });
  } catch {
    return url;
  }
}
