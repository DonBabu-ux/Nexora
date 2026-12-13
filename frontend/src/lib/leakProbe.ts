import {vpn} from './vpn';

/**
 * On-device leak probes (Stage 2). Everything here runs through the
 * device's current interfaces and reports only what was actually observed:
 *
 * - Tunnel evidence comes from the native GoBackend status (handshake +
 *   byte counters) — never inferred from an API response.
 * - IPv4/IPv6 probes fetch an IP-echo service; when the tunnel is up the
 *   request egresses via the VPN interface, but the result alone cannot
 *   attribute the exit to the tunnel vs. a leak. Labels say exactly that.
 * - DNS: no controlled canary domain exists yet, so DNS leak state stays
 *   `not_run` instead of guessing.
 *
 * No scores are manufactured. Timeouts fail closed to `unavailable`.
 */

export type LeakProbeResult = {
  tunnelState: string;
  handshakeEpochMs: number | null;
  rxBytes: number | null;
  txBytes: number | null;
  ipv4Egress: string | null;
  ipv6Egress: string | null;
  /** IP-geolocation of the observed IPv4 egress (approximate by nature). */
  geoCountry: string | null;
  geoCity: string | null;
  geoVerified: boolean;
  dnsLeak: 'not_run';
  checkedAt: string;
  note: string;
};

async function fetchGeo(ip: string): Promise<{country: string | null; city: string | null}> {
  try {
    const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {headers: {Accept: 'application/json'}} as any);
    if (!res.ok) return {country: null, city: null};
    const data: any = await res.json();
    return {
      country: typeof data?.country_name === 'string' ? data.country_name : null,
      city: typeof data?.city === 'string' ? data.city : null,
    };
  } catch {
    return {country: null, city: null};
  }
}

async function fetchText(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {signal: controller?.signal} as any);
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    return text && text.length < 80 ? text : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runOnDeviceLeakProbe(): Promise<LeakProbeResult> {
  const checkedAt = new Date().toISOString();
  let tunnelState = 'unavailable';
  let handshakeEpochMs: number | null = null;
  let rxBytes: number | null = null;
  let txBytes: number | null = null;
  if (vpn.available()) {
    try {
      const st: any = await vpn.getStatus();
      tunnelState = String(st?.state || 'unknown');
      handshakeEpochMs = typeof st?.handshakeEpochMs === 'number' && st.handshakeEpochMs > 0 ? st.handshakeEpochMs : null;
      rxBytes = typeof st?.rxBytes === 'number' ? st.rxBytes : null;
      txBytes = typeof st?.txBytes === 'number' ? st.txBytes : null;
    } catch {
      tunnelState = 'unavailable';
    }
  }
  const [ipv4Egress, ipv6Egress] = await Promise.all([
    fetchText('https://api.ipify.org'),
    fetchText('https://api64.ipify.org'),
  ]);
  const geo = ipv4Egress ? await fetchGeo(ipv4Egress) : {country: null, city: null};
  return {
    tunnelState,
    handshakeEpochMs,
    rxBytes,
    txBytes,
    ipv4Egress,
    ipv6Egress,
    geoCountry: geo.country,
    geoCity: geo.city,
    geoVerified: Boolean(ipv4Egress && geo.country),
    dnsLeak: 'not_run',
    checkedAt,
    note: 'Egress IPs are as observed by the device right now; IP geolocation is approximate. Attribution to tunnel vs. leak requires comparing against the gateway exit IP on a provisioned gateway (M3.8 runbook).',
  };
}
