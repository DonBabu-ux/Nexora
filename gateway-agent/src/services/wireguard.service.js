import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * In-memory WireGuard driver for local development/tests ONLY.
 * Mirrors the real driver's idempotency semantics:
 *  - provisioning the same peer twice converges to the same state
 *  - revoking an absent peer succeeds
 * This is a test double, not evidence that a real tunnel works.
 */
export class MockWireGuard {
  constructor() {
    this.peers = new Map(); // publicKey -> {publicKey, allowedIps:Set<string>}
  }

  async provision({publicKey, tunnelAddress}) {
    const existing = this.peers.get(publicKey);
    if (existing) existing.allowedIps = new Set([tunnelAddress]);
    else this.peers.set(publicKey, {publicKey, allowedIps: new Set([tunnelAddress])});
    return {applied: true, alreadyPresent: !!existing};
  }

  async revoke({publicKey}) {
    const existed = this.peers.delete(publicKey);
    return {applied: true, alreadyPresent: !existed};
  }

  async listPeers() {
    return [...this.peers.values()]
      .map((p) => ({publicKey: p.publicKey, allowedIps: [...p.allowedIps]}))
      .sort((a, b) => a.publicKey.localeCompare(b.publicKey));
  }

  async interfaceUp() {
    return true;
  }
}

/**
 * Real driver. Invokes `wg` via execFile with fixed argument arrays — never
 * a shell, never interpolation. The interface name comes only from agent
 * configuration (validated), peer keys/addresses are validated before use.
 *
 * Required privileges: the agent must be able to run `wg set` on its one
 * interface (e.g. membership of the wireguard group / a scoped sudoers rule
 * for exactly `wg set wg0 peer ...`, run as a dedicated user). See README.
 */
const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const WG_INTERFACE_RE = /^[A-Za-z0-9_.-]{1,15}$/;
const TUNNEL_32_RE = /^\d{1,3}(\.\d{1,3}){3}\/32$/;

function assertPeerArgs({publicKey, tunnelAddress} = {}) {
  if (!WG_KEY_RE.test(publicKey || '')) throw new Error('invalid WireGuard public key');
  if (tunnelAddress !== undefined && !TUNNEL_32_RE.test(tunnelAddress)) {
    throw new Error('tunnelAddress must be a single IPv4 /32');
  }
}

export class SystemWireGuard {
  constructor({wgInterface = 'wg0', run = null, useSudo = false} = {}) {
    if (!WG_INTERFACE_RE.test(wgInterface)) throw new Error(`invalid WireGuard interface name: ${wgInterface}`);
    this.wgInterface = wgInterface;
    // Fixed argv prefix: either plain `wg` (unit runs as root) or
    // `sudo -n wg` (unit runs unprivileged with a scoped sudoers rule).
    this.commandPrefix = useSudo ? ['sudo', '-n', 'wg'] : ['wg'];
    this.run = run || (async (cmd, args) => {
      const {stdout} = await execFileAsync(cmd, args, {timeout: 15000, maxBuffer: 1024 * 1024});
      return {stdout};
    });
  }

  async provision({publicKey, tunnelAddress}) {
    assertPeerArgs({publicKey, tunnelAddress});
    await this.run(this.commandPrefix[0], [...this.commandPrefix.slice(1), 'set', this.wgInterface, 'peer', publicKey, 'allowed-ips', tunnelAddress]);
    return {applied: true};
  }

  async revoke({publicKey}) {
    assertPeerArgs({publicKey});
    await this.run(this.commandPrefix[0], [...this.commandPrefix.slice(1), 'set', this.wgInterface, 'peer', publicKey, 'remove']);
    return {applied: true};
  }

  async listPeers() {
    const {stdout} = await this.run(this.commandPrefix[0], [...this.commandPrefix.slice(1), 'show', this.wgInterface, 'dump']);
    const lines = String(stdout || '').split('\n').filter((l) => l.trim().length);
    // First line is the interface itself; peer lines are tab-separated:
    // public-key \t preshared-key \t endpoint \t allowed-ips \t handshake \t rx \t tx \t keepalive
    return lines.slice(1).map((line) => {
      const fields = line.split('\t');
      const allowedRaw = (fields[3] || '').trim();
      return {
        publicKey: fields[0],
        allowedIps: !allowedRaw || allowedRaw === '(none)' ? [] : allowedRaw.split(',').map((s) => s.trim()).filter(Boolean),
      };
    }).filter((p) => p.publicKey);
  }

  async interfaceUp() {
    try {
      await this.run(this.commandPrefix[0], [...this.commandPrefix.slice(1), 'show', this.wgInterface]);
      return true;
    } catch {
      return false;
    }
  }
}

export function createWireGuardDriver({mockWg = false, wgInterface = 'wg0', run = null, useSudo = false} = {}) {
  return mockWg ? new MockWireGuard() : new SystemWireGuard({wgInterface, run, useSudo});
}
