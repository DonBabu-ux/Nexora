import {getPool} from '../config/db.js';
import {env} from '../config/env.js';
import {queueRevokeForAssignment} from '../services/gatewayProvisioning.service.js';

/**
 * Pure timeout/expiry decision for one operation. Exported for unit tests.
 * op: {status, type, attempts, dispatched_at, expires_at, assignmentStatus}
 */
export function decideTimeoutAction(op, nowMs, {dispatchTimeoutMs, maxAttempts}) {
  if (op.status === 'DISPATCHED' && op.dispatched_at) {
    const dispatchedAt = new Date(op.dispatched_at).getTime();
    if (Number.isFinite(dispatchedAt) && nowMs - dispatchedAt < dispatchTimeoutMs) return null;
    if ((op.attempts || 0) >= maxAttempts) {
      let assignmentNextStatus = null;
      if (op.type === 'PROVISION_PEER' && op.assignmentStatus !== 'REVOKING') {
        assignmentNextStatus = 'FAILED';
      } else if (op.type === 'REVOKE_PEER') {
        // Never mark REVOKED without agent confirmation; stay REVOKING and
        // let the repair step queue a fresh attempt.
        assignmentNextStatus = 'REVOKING';
      } else if (op.type === 'PROVISION_PEER' && op.assignmentStatus === 'REVOKING') {
        assignmentNextStatus = 'REVOKING';
      }
      return {action: 'FAIL', assignmentNextStatus};
    }
    return {
      action: 'REQUEUE',
      assignmentNextStatus: op.type === 'PROVISION_PEER' && op.assignmentStatus === 'PROVISIONING' ? 'PENDING' : (op.assignmentStatus || null),
    };
  }
  if (op.status === 'PENDING' && op.expires_at) {
    const expiresAt = new Date(op.expires_at).getTime();
    if (Number.isFinite(expiresAt) && expiresAt <= nowMs) {
      let assignmentNextStatus = null;
      if (op.type === 'PROVISION_PEER' && op.assignmentStatus === 'PENDING') assignmentNextStatus = 'FAILED';
      return {action: 'EXPIRE', assignmentNextStatus};
    }
  }
  return null;
}

async function applyDecision(conn, op, decision) {
  if (decision.action === 'REQUEUE') {
    await conn.query(
      `UPDATE gateway_operations SET status = 'PENDING', dispatched_at = NULL,
         expires_at = DATE_ADD(NOW(), INTERVAL ? SECOND)
       WHERE id = ? AND status = 'DISPATCHED'`,
      [env.gateway.operationTtlSeconds, op.id],
    );
  } else {
    await conn.query(
      `UPDATE gateway_operations SET status = ?, last_error = ?
       WHERE id = ? AND status IN ('DISPATCHED','PENDING')`,
      [decision.action === 'FAIL' ? 'FAILED' : 'EXPIRED',
       decision.action === 'FAIL' ? 'dispatch timeout: agent did not acknowledge' : 'operation expired before dispatch',
       op.id],
    );
  }
  if (op.assignment_id && decision.assignmentNextStatus) {
    await conn.query(
      'UPDATE gateway_peer_assignments SET status = ?, last_error = ? WHERE id = ?',
      [decision.assignmentNextStatus,
       decision.action === 'REQUEUE' ? 'provisioning dispatch timed out; queued for retry' : 'provisioning timed out or expired; see gateway operations',
       op.assignment_id],
    );
  }
}

/**
 * One sweep: timeouts on dispatched operations, expiry of queued ones,
 * fresh revoke operations for REVOKING assignments with nothing open,
 * and expired replay-nonce cleanup. Safe to run concurrently (row locks).
 */
export async function runProvisioningSweep(poolOverride, nowMs = Date.now()) {
  const pool = poolOverride || getPool();
  const counts = {requeued: 0, failed: 0, expired: 0, revokeRepairs: 0, noncesDeleted: 0};
  try {
    const [opRows] = await pool.query(
      `SELECT o.id, o.type, o.status, o.attempts, o.dispatched_at, o.expires_at, o.assignment_id,
              a.status AS assignment_status
       FROM gateway_operations o
       LEFT JOIN gateway_peer_assignments a ON a.id = o.assignment_id
       WHERE o.status IN ('DISPATCHED','PENDING')`,
    );
    for (const row of opRows) {
      const op = {...row, assignmentStatus: row.assignment_status};
      const decision = decideTimeoutAction(op, nowMs, {
        dispatchTimeoutMs: env.gateway.dispatchTimeoutMs,
        maxAttempts: env.gateway.maxAttempts,
      });
      if (!decision) continue;
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [locked] = await conn.query('SELECT * FROM gateway_operations WHERE id = ? LIMIT 1 FOR UPDATE', [op.id]);
        if (!locked[0]) { await conn.rollback(); continue; }
        const [aRows] = op.assignment_id
          ? await conn.query('SELECT status FROM gateway_peer_assignments WHERE id = ? LIMIT 1 FOR UPDATE', [op.assignment_id])
          : [[]];
        const freshDecision = decideTimeoutAction(
          {...locked[0], assignmentStatus: aRows[0]?.status || op.assignmentStatus},
          nowMs,
          {dispatchTimeoutMs: env.gateway.dispatchTimeoutMs, maxAttempts: env.gateway.maxAttempts},
        );
        if (!freshDecision) { await conn.rollback(); continue; }
        await applyDecision(conn, locked[0], freshDecision);
        await conn.commit();
        if (freshDecision.action === 'REQUEUE') counts.requeued++;
        else if (freshDecision.action === 'FAIL') counts.failed++;
        else counts.expired++;
      } catch (e) {
        await conn.rollback().catch(() => {});
        throw e;
      } finally {
        conn.release();
      }
    }

    const [revoking] = await pool.query(
      `SELECT * FROM gateway_peer_assignments WHERE status = 'REVOKING'`,
    );
    for (const assignment of revoking) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [locked] = await conn.query('SELECT * FROM gateway_peer_assignments WHERE id = ? LIMIT 1 FOR UPDATE', [assignment.id]);
        if (!locked[0] || locked[0].status !== 'REVOKING') { await conn.rollback(); continue; }
        const opId = await queueRevokeForAssignment(conn, locked[0]);
        await conn.commit();
        if (opId) counts.revokeRepairs++;
      } catch (e) {
        await conn.rollback().catch(() => {});
        throw e;
      } finally {
        conn.release();
      }
    }

    const [del] = await pool.query('DELETE FROM gateway_request_nonces WHERE expires_at < NOW()');
    counts.noncesDeleted = del?.affectedRows || 0;
    return counts;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') {
      console.warn('[gateway-job] tables missing (run migrations); sweep skipped');
      return counts;
    }
    throw e;
  }
}

let timer = null;

export function startGatewayProvisioningJob(poolOverride) {
  if (timer) return stopGatewayProvisioningJob;
  if (!env.gateway.jobEnabled) return stopGatewayProvisioningJob;
  const tick = () => {
    runProvisioningSweep(poolOverride).catch((e) => console.error('[gateway-job] sweep failed:', e.message));
  };
  timer = setInterval(tick, env.gateway.jobIntervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  console.log(`[gateway-job] provisioning sweep every ${env.gateway.jobIntervalMs}ms`);
  return stopGatewayProvisioningJob;
}

export function stopGatewayProvisioningJob() {
  if (timer) { clearInterval(timer); timer = null; }
}
