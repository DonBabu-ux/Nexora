// M2 device-registration PoP contract tests (no DB required).
// Run: npm test   (node --test src/services/devices.service.test.js)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {issueNonce, consumeNonce, verifyPopSignature} from './devices.service.js';

function makeEd25519Keypair() {
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ed25519');
  const spki = publicKey.export({format: 'der', type: 'spki'});
  const rawPublic = spki.subarray(spki.length - 32); // last 32 bytes = raw Ed25519 public key
  return {privateKey, rawPublic};
}

function signMessage({privateKey, userId, nonce}) {
  const message = Buffer.from(`nexora.device.register.v1:${userId}:${nonce}`, 'utf8');
  return crypto.sign(null, message, privateKey).toString('base64');
}

test('issueNonce issues a single-use nonce bound to the user (memory fallback)', async () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce, expiresInSeconds} = await issueNonce(userId);
  assert.equal(expiresInSeconds, 300);
  assert.equal(await consumeNonce(userId, nonce), true);
  // Single use: second consume must fail (replay protection).
  assert.equal(await consumeNonce(userId, nonce), false);
  // A nonce issued for one user must not be consumable by another.
  const other = await issueNonce(userId);
  assert.equal(await consumeNonce('01OTHERUSER00000000000000', other.nonce), false);
  assert.equal(await consumeNonce(userId, 'never-issued-nonce-value'), false);
});

test('verifyPopSignature accepts a valid Ed25519 signature over the register context', async () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce} = await issueNonce(userId);
  const {privateKey, rawPublic} = makeEd25519Keypair();
  const signature = signMessage({privateKey, userId, nonce});
  assert.equal(
    verifyPopSignature({popPublicKeyB64: rawPublic.toString('base64'), nonce, signatureB64: signature, userId}),
    true,
  );
});

test('verifyPopSignature rejects wrong-user, wrong-nonce and tampered signatures', async () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce} = await issueNonce(userId);
  const {privateKey, rawPublic} = makeEd25519Keypair();
  const popPublicKeyB64 = rawPublic.toString('base64');
  const signature = signMessage({privateKey, userId, nonce});
  // Signed for a different userId must not verify for this userId.
  assert.equal(
    verifyPopSignature({popPublicKeyB64, nonce, signatureB64: signature, userId: '01OTHERUSER00000000000000'}),
    false,
  );
  // Signed over a different nonce must not verify.
  assert.equal(
    verifyPopSignature({popPublicKeyB64, nonce: nonce + 'x', signatureB64: signature, userId}),
    false,
  );
  // Tampered signature must not verify.
  const tampered = Buffer.from(signature, 'base64');
  tampered[0] ^= 0xff;
  assert.equal(
    verifyPopSignature({popPublicKeyB64, nonce, signatureB64: tampered.toString('base64'), userId}),
    false,
  );
  // Signature from a different keypair must not verify.
  const other = makeEd25519Keypair();
  const foreign = signMessage({privateKey: other.privateKey, userId, nonce});
  assert.equal(
    verifyPopSignature({popPublicKeyB64, nonce, signatureB64: foreign, userId}),
    false,
  );
});

test('verifyPopSignature accepts base64url-encoded signatures', async () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce} = await issueNonce(userId);
  const {privateKey, rawPublic} = makeEd25519Keypair();
  const signature = signMessage({privateKey, userId, nonce})
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(
    verifyPopSignature({popPublicKeyB64: rawPublic.toString('base64'), nonce, signatureB64: signature, userId}),
    true,
  );
});

test('DB-backed nonce store: issue+consume via registration_nonces semantics', async () => {
  const rows = new Map();
  const fakePool = {
    async query(sql, params = []) {
      const norm = sql.replace(/\s+/g, ' ');
      if (norm.startsWith('INSERT INTO registration_nonces')) {
        const key = `${params[1]}:${params[2]}`;
        if (rows.has(key)) { const e = new Error('dup'); e.code = 'ER_DUP_ENTRY'; throw e; }
        rows.set(key, true);
        return [{affectedRows: 1}, []];
      }
      if (norm.startsWith('DELETE FROM registration_nonces')) {
        const key = `${params[0]}:${params[1]}`;
        const had = rows.delete(key);
        return [{affectedRows: had ? 1 : 0}, []];
      }
      throw new Error('unexpected SQL: ' + norm.slice(0, 80));
    },
  };
  const userId = '01DBUSER000000000000000001';
  const issued = await issueNonce(userId, fakePool);
  assert.equal(issued.store, 'db');
  assert.equal(rows.size, 1);
  // Raw nonce must never be stored (only its hash as map key suffix).
  assert.ok(![...rows.keys()].some((k) => k.includes(issued.nonce)), 'raw nonce not stored');
  assert.equal(await consumeNonce(userId, issued.nonce, fakePool), true);
  assert.equal(await consumeNonce(userId, issued.nonce, fakePool), false);
  assert.equal(rows.size, 0);
});

test('nonce fallback: DB failure falls back to single-use memory store', async () => {
  const failingPool = {async query() { const e = new Error('connect refused'); e.code = 'ECONNREFUSED'; throw e; }};
  const userId = '01FALLBACKUSER00000000001';
  const issued = await issueNonce(userId, failingPool);
  assert.equal(issued.store, 'memory');
  assert.equal(await consumeNonce(userId, issued.nonce, failingPool), true);
  assert.equal(await consumeNonce(userId, issued.nonce, failingPool), false);
});
