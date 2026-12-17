// Online play over WebRTC with PeerJS. The public PeerJS broker only introduces
// the two browsers; game data then flows directly between them.
// The host runs the game; the guest sends its controls and draws the host's snapshots.
import { Peer } from 'peerjs';

const PREFIX = 'downtown-dunk-89-v1-';
const OPTS = { debug: 0 };

/**
 * @param {string} code
 * @param {{onReady: () => void, onGuest: () => void, onData: (d: any) => void, onLeft: () => void, onError: (type: string) => void}} h
 */
export function hostMatch(code, h) {
  const peer = new Peer(PREFIX + code, OPTS);
  /** @type {import('peerjs').DataConnection|null} */
  let conn = null;
  peer.on('open', () => h.onReady());
  peer.on('connection', (c) => {
    if (conn) { c.on('open', () => c.close()); return; } // one opponent per match
    conn = c;
    c.on('open', () => h.onGuest());
    c.on('data', (d) => h.onData(d));
    c.on('close', () => { if (conn === c) { conn = null; h.onLeft(); } });
    c.on('error', () => {});
  });
  peer.on('error', (e) => h.onError(e.type));
  return {
    send(d) { if (conn && conn.open) conn.send(d); },
    connected: () => !!(conn && conn.open),
    close() { peer.destroy(); },
  };
}

/**
 * @param {string} code
 * @param {{onOpen: () => void, onData: (d: any) => void, onLeft: () => void, onError: (type: string) => void}} h
 */
export function joinMatch(code, h) {
  const peer = new Peer(OPTS);
  /** @type {import('peerjs').DataConnection|null} */
  let conn = null;
  peer.on('open', () => {
    conn = peer.connect(PREFIX + code, { serialization: 'json' });
    conn.on('open', () => h.onOpen());
    conn.on('data', (d) => h.onData(d));
    conn.on('close', () => h.onLeft());
    conn.on('error', () => {});
  });
  peer.on('error', (e) => h.onError(e.type));
  return {
    send(d) { if (conn && conn.open) conn.send(d); },
    close() { peer.destroy(); },
  };
}
