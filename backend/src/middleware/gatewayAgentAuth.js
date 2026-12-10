import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';
import {sha256Hex} from '../utils/crypto.js';
import {isTimestampFresh, verifyGatewaySignatureWithKey} from '../utils/gatewaySigning.js';

const MAX_SKEW_SECONDS = 300;
const NONCE_TTL_SECONDS = 600;

function unauthorized(res, code, message) {
  return res.status(401).json({error: {code, message}});
}

/**
 * Authenticates gateway-agent requests.
 *
 * Identity is derived ONLY from a verified credential: the caller presents a
 * gateway id, but authorization comes from matching an active credential's
 * stored hash against the request HMAC. Any gatewayId inside a request body
 * is ignored for authorization purposes.
 *
 * Checks, in order: headers present → timestamp fresh (±300 s) → signature
 * valid for some active credential of that gateway over
 * METHOD/PATH/TIMESTAMP/NONCE/sha256(rawBody) → nonce not replayed (unique
 * insert; replays rejected across restarts/instances).
 */
export async function requireGatewayAuth(req, res, next) {
  try {
    const gatewayId = req.headers['x-nexora-gateway-id'];
    const timestamp = req.headers['x-nexora-timestamp'];
    const nonce = req.headers['x-nexora-nonce'];
    const signature = req.headers['x-nexora-signature'];
    const contractVersion = req.headers['x-nexora-contract-version'] || '1';

    if (!gatewayId || !timestamp || !nonce || !signature) {
      return unauthorized(res, 'GATEWAY_UNAUTHENTICATED', 'Missing gateway authentication headers');
    }
    if (contractVersion !== '1') {
      return unauthorized(res, 'UNSUPPORTED_CONTRACT_VERSION', `Unsupported gateway contract version: ${contractVersion}`);
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (!isTimestampFresh(timestamp, nowSeconds, MAX_SKEW_SECONDS)) {
      return unauthorized(res, 'STALE_TIMESTAMP', 'Gateway request timestamp is outside the allowed window');
    }
    if (String(nonce).length < 16 || String(nonce).length > 256) {
      return unauthorized(res, 'GATEWAY_UNAUTHENTICATED', 'Invalid gateway nonce');
    }

    const pool = getPool();
    const [credRows] = await pool.query(
      `SELECT id, server_id, secret_hash FROM gateway_agent_credentials
       WHERE server_id = ? AND status = 'active' AND revoked_at IS NULL`,
      [gatewayId],
    );
    if (!credRows.length) {
      return unauthorized(res, 'GATEWAY_UNAUTHENTICATED', 'Unknown or revoked gateway credential');
    }

    const bodyRaw = req.rawBody ?? '';
    const path = req.originalUrl || req.url;
    const matched = credRows.find((c) => verifyGatewaySignatureWithKey(
      c.secret_hash,
      {method: req.method, path, timestamp, nonce, body: bodyRaw},
      signature,
    ));
    if (!matched) {
      return unauthorized(res, 'GATEWAY_UNAUTHENTICATED', 'Invalid gateway signature');
    }

    // Replay protection: unique (server_id, nonce_hash). A duplicate insert
    // means this exact signed request was already presented.
    try {
      await pool.query(
        `INSERT INTO gateway_request_nonces (id, server_id, nonce_hash, expires_at)
         VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
        [newId(), gatewayId, sha256Hex(String(nonce)), NONCE_TTL_SECONDS],
      );
    } catch (e) {
      if (e && e.code === 'ER_DUP_ENTRY') {
        return unauthorized(res, 'REPLAY_DETECTED', 'Gateway request nonce already used');
      }
      throw e;
    }

    await pool.query('UPDATE gateway_agent_credentials SET last_used_at = NOW() WHERE id = ?', [matched.id])
      .catch(() => {});
    req.gateway = {serverId: gatewayId, credentialId: matched.id, contractVersion};
    return next();
  } catch (err) {
    return next(err);
  }
}
