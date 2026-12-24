/** The ICE user name and password that a connection answers to. */
export interface Name {
  user: string;
  pass: string;
}

/** What one browser has to know about another to find it, and to be sure it found the right one. */
export interface Peer extends Name {
  /** SHA-256 of its certificate, 64 hex digits */
  print: string;
  routes: Route[];
}

/** A place where a peer may be found. */
export interface Route {
  /** IPv4, IPv6, or the `.local` name a browser gives out to keep the address to itself */
  address: string;
  port: number;
  /** the address a STUN server saw, not one of the device's own */
  outer: boolean;
}

export type Form = 'v4' | 'v6' | 'name';
export const formOf = (address: string): Form =>
  address.endsWith('.local') ? 'name' : address.includes(':') ? 'v6' : 'v4';

// Inside a network, and inside that of a provider.
const INNER = /^(10|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./;
/** Whether a device on another network can find somebody there. */
export const leadsOut = ({ address, outer }: Route) => outer || (formOf(address) === 'v4' ? !INNER.test(address) : formOf(address) === 'v6');

// With the camera allowed, a browser lists every interface, virtual machines and tunnels
// included. IPv4 is cheap to carry, and which one is the Wi-Fi cannot be told.
const ROOM: Record<Form, number> = { v4: 4, name: 2, v6: 1 };

// Loopback, unconfigured, and the made-up addresses that proxies use; then global IPv6 only.
const useful = (address: string) => !/^(0|127|169\.254|198\.1[89])\./.test(address) && (formOf(address) !== 'v6' || /^[23]/.test(address));

/** Takes out of a browser's own description the little that another browser cannot guess. */
export function readSdp(sdp: string): Peer {
  const find = (re: RegExp) => {
    const m = re.exec(sdp);
    if (!m) throw new Error(`no ${re} in the description`);
    return m[1];
  };
  const room = { host: { ...ROOM }, srflx: { v4: 1, v6: 1, name: 0 } };
  const routes: Route[] = [];
  for (const [, address, port, type] of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ (host|srflx)/gim)) {
    const kind = type as keyof typeof room;
    if (useful(address) && room[kind][formOf(address)]-- > 0) {
      routes.push({ address: address.toLowerCase(), port: Number(port), outer: kind === 'srflx' });
    }
  }
  return {
    user: find(/^a=ice-ufrag:(\S+)/m),
    pass: find(/^a=ice-pwd:(\S+)/m),
    print: find(/^a=fingerprint:sha-256 ((?:[0-9a-f]{2}:){31}[0-9a-f]{2})/im).replaceAll(':', '').toLowerCase(),
    routes,
  };
}

/** One route in the form a browser is told about it. `again` sets repeats apart, or they would be dropped as known. */
export function candidate(r: Route, rank: number, again: number): string {
  const priority = (r.outer ? 100 : 126) * 2 ** 24 + (65535 - rank) * 256 + 255;
  const type = r.outer ? 'srflx raddr 0.0.0.0 rport 0' : 'host';
  return `candidate:${again * 16 + rank} 1 udp ${priority} ${r.address} ${r.port} typ ${type}`;
}

/** Writes a description that a browser accepts as the peer's own. The routes follow as candidates. */
export function writeSdp(p: Peer, setup: 'active' | 'passive' | 'actpass'): string {
  return [
    'v=0',
    'o=- 1 1 IN IP4 0.0.0.0',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    'a=mid:0',
    `a=ice-ufrag:${p.user}`,
    `a=ice-pwd:${p.pass}`,
    'a=ice-options:trickle',
    `a=fingerprint:sha-256 ${p.print.toUpperCase().match(/../g)!.join(':')}`,
    `a=setup:${setup}`,
    'a=sctp-port:5000',
    'a=max-message-size:65536',
    '',
  ].join('\r\n');
}

/** Puts another name into a browser's own description. */
export const rename = (sdp: string, { user, pass }: Name) => sdp.replace(/^a=ice-ufrag:.*$/m, `a=ice-ufrag:${user}`).replace(/^a=ice-pwd:.*$/m, `a=ice-pwd:${pass}`);
