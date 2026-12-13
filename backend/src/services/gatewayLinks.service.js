import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';
import {validatePeerPayload} from '../validators/gateway.validator.js';
import {
  createProvisionRequest,
  getServerById,
  insertOperation,
} from './gatewayProvisioning.service.js';
import {isGatewaySelectable, normalizeOwnership} from './servers.service.js';
import {assertExitSelectable} from './gatewayExits.service.js';

const poolOf = (o) => o || getPool();

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

async function loadServerRow(pool, serverId) {
  const [rows] = await pool.query(
    `SELECT s.*, sl.country_code, sl.country_name, sl.city
     FROM vpn_servers s JOIN vpn_server_locations sl ON sl.id = s.location_id
     WHERE s.id = ? LIMIT 1`,
    [serverId],
  );
  return rows[0] || null;
}

function linkAddresses(n) {
  return {entry: `100.64.${n}.1/32`, exit: `100.64.${n}.2/32`};
}

async function getOrCreateLink(conn, entryRow, exitRow) {
  const [existing] = await conn.query(
    'SELECT * FROM gateway_links WHERE entry_server_id = ? AND exit_server_id = ? LIMIT 1 FOR UPDATE',
    [entryRow.id, exitRow.id],
  );
  if (existing.length) return existing[0];
  const [countRows] = await conn.query('SELECT COUNT(*) AS n FROM gateway_links');
  const n = Number(countRows[0]?.n || 0) + 1;
  if (n > 250) throw fail(503, 'LINK_ADDRESS_SPACE_EXHAUSTED', 'No link addresses remain in the reserved range');
  const addrs = linkAddresses(n);
  const id = newId();
  const cleanup = () => conn.query(
    `INSERT INTO gateway_links (id, entry_server_id, exit_server_id, entry_link_address, exit_link_address, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
    [id, entryRow.id, exitRow.id, addrs.entry, addrs.exit],
  );
  await cleanup();
  const [rows] = await conn.query('SELECT * FROM gateway_links WHERE id = ? LIMIT 1', [id]);
  return rows[0];
}

async function queueLinkOperations(conn, link, entryRow, exitRow) {
  // Entry agent learns the exit's link identity; mirrored for the exit agent.
  const toEntry = validatePeerPayload(
    {
      publicKey: exitRow.link_wg_public_key,
      tunnelAddress: link.exit_link_address,
      wgInterface: entryRow.link_wg_interface,
      purpose: 'multihop-link',
      linkId: link.id,
    },
    {wgInterface: entryRow.link_wg_interface},
  );
  const toExit = validatePeerPayload(
    {
      publicKey: entryRow.link_wg_public_key,
      tunnelAddress: link.entry_link_address,
      wgInterface: exitRow.link_wg_interface,
      purpose: 'multihop-link',
      linkId: link.id,
    },
    {wgInterface: exitRow.link_wg_interface},
  );
  await insertOperation(conn, {serverId: entryRow.id, assignmentId: null, type: 'PROVISION_PEER', payload: toEntry});
  await insertOperation(conn, {serverId: exitRow.id, assignmentId: null, type: 'PROVISION_PEER', payload: toExit});
}

/**
 * Creates (or reuses) an authenticated entry<->exit link. Link interfaces are
 * operator-preprovisioned on each gateway (see runbook); the agent only adds
 * the remote link peer via the existing scoped wg path. Until both agents
 * ack, the link stays pending and multi-hop connects fail closed.
 */
export async function ensureGatewayLink(entryServerId, exitServerId, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const entryRow = await loadServerRow(conn, entryServerId);
    const exitRow = await loadServerRow(conn, exitServerId);
    if (!entryRow || !exitRow) throw fail(404, 'GATEWAY_NOT_FOUND', 'Entry or exit gateway not found');
    const entryRole = entryRow.role || 'both';
    const exitRole = exitRow.role || 'both';
    if (!['entry', 'both'].includes(entryRole)) throw fail(403, 'INVALID_GATEWAY_ROLE', 'Selected entry gateway cannot act as an entry hop');
    if (!['exit', 'both'].includes(exitRole)) throw fail(403, 'INVALID_GATEWAY_ROLE', 'Selected exit gateway cannot act as an exit hop');
    if ((entryRow.address_pool_cidr || '10.66.0.0/24') === (exitRow.address_pool_cidr || '10.66.0.0/24')) {
      throw fail(400, 'MULTIHOP_POOL_COLLISION', 'Entry and exit gateways must use different tunnel address pools for multi-hop');
    }
    for (const [label, r] of [['entry', entryRow], ['exit', exitRow]]) {
      if (!r.link_wg_public_key || !r.link_endpoint || !r.link_wg_interface) {
        throw fail(503, 'LINK_NOT_CONFIGURED', `The ${label} gateway has no multi-hop link identity configured`);
      }
    }
    const link = await getOrCreateLink(conn, entryRow, exitRow);
    if (link.status !== 'active' && link.status !== 'revoked') {
      await queueLinkOperations(conn, link, entryRow, exitRow);
      await conn.query(
        `UPDATE gateway_links SET status = 'pending', last_error = NULL WHERE id = ?`,
        [link.id],
      );
    }
    await conn.commit();
    const [rows] = await pool.query('SELECT * FROM gateway_links WHERE id = ? LIMIT 1', [link.id]);
    return rows[0];
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function getGatewayLink(entryServerId, exitServerId, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const [rows] = await pool.query(
    'SELECT * FROM gateway_links WHERE entry_server_id = ? AND exit_server_id = ? LIMIT 1',
    [entryServerId, exitServerId],
  );
  return rows[0] || null;
}

/**
 * Multi-hop connect preparation: validates entry/exit eligibility + roles,
 * ensures the link (queueing establishment operations if needed), and — only
 * once the link is ACTIVE — provisions the client peer on the entry gateway
 * and records the route assignment. Fail-closed otherwise.
 */
export async function createMultiHopRoute({userId, role = null, deviceId, publicKey, entryGatewayId, exitGatewayId, exitId = null}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const entryRow = await loadServerRow(pool, entryGatewayId);
  const exitRow = await loadServerRow(pool, exitGatewayId);
  if (!entryRow || !exitRow) throw fail(404, 'GATEWAY_NOT_FOUND', 'Entry or exit gateway not found');
  for (const [label, row] of [['entry', entryRow], ['exit', exitRow]]) {
    if (!isGatewaySelectable(row, {userId, role, requireFreshHeartbeat: true})) {
      throw fail(403, 'GATEWAY_NOT_AVAILABLE', `The ${label} gateway is not available for multi-hop routing`);
    }
  }
  if (exitId) await assertExitSelectable(pool, exitGatewayId, exitId);

  const link = await ensureGatewayLink(entryGatewayId, exitGatewayId, pool);
  if (link.status !== 'active') {
    const err = fail(503, 'MULTIHOP_LINK_NOT_READY', 'Multi-hop link is being established; no configuration was issued. Retry once both gateways confirm the link.');
    err.linkId = link.id;
    throw err;
  }

  const entryServer = await getServerById(entryGatewayId, pool);
  const created = await createProvisionRequest({userId, deviceId, publicKey, server: entryServer, exitId}, pool);
  const assignmentId = created.assignment.id;
  const routeAssignmentId = newId();
  try {
    await pool.query(
      `INSERT INTO gateway_assignments
         (id, entry_server_id, exit_server_id, device_id, peer_assignment_id, exit_id, link_id, reason, assigned_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'multihop', NOW())`,
      [routeAssignmentId, entryGatewayId, exitGatewayId, deviceId, assignmentId, exitId || null, link.id],
    );
  } catch (e) {
    if (!e || !['ER_BAD_FIELD_ERROR', 'ER_NO_SUCH_TABLE'].includes(e.code)) throw e;
    await pool.query(
      `INSERT INTO gateway_assignments (id, entry_server_id, exit_server_id, device_id, assigned_at)
       VALUES (?, ?, ?, ?, NOW())`,
      [routeAssignmentId, entryGatewayId, exitGatewayId, deviceId],
    );
  }
  return {
    assignmentId,
    assignment: created.assignment,
    linkId: link.id,
    routeAssignmentId,
    entryServer,
    exitServerId,
  };
}

export async function revokeGatewayLink(entryServerId, exitServerId, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT * FROM gateway_links WHERE entry_server_id = ? AND exit_server_id = ? LIMIT 1 FOR UPDATE',
      [entryServerId, exitServerId],
    );
    const link = rows[0];
    if (!link) throw fail(404, 'LINK_NOT_FOUND', 'Multi-hop link not found');
    await conn.query(`UPDATE gateway_links SET status = 'revoked' WHERE id = ?`, [link.id]);
    const entryRow = await loadServerRow(conn, entryServerId);
    const exitRow = await loadServerRow(conn, exitServerId);
    if (entryRow?.link_wg_public_key && exitRow?.link_wg_public_key) {
      const payload = validatePeerPayload(
        {publicKey: exitRow.link_wg_public_key, tunnelAddress: link.exit_link_address, wgInterface: entryRow.link_wg_interface, purpose: 'multihop-link', linkId: link.id},
        {wgInterface: entryRow.link_wg_interface},
      );
      await insertOperation(conn, {serverId: entryServerId, assignmentId: null, type: 'REVOKE_PEER', payload});
    }
    await conn.commit();
    return {linkId: link.id, status: 'revoked'};
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}
