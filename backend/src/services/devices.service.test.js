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

test('issueNonce issues a single-use nonce bound to the user', () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce, expiresInSeconds} = issueNonce(userId);
  assert.equal(expiresInSeconds, 300);
  assert.equal(consumeNonce(userId, nonce), true);
  // Single use: second consume must fail (replay protection).
  assert.equal(consumeNonce(userId, nonce), false);
  // A nonce issued for one user must not be consumable by another.
  const other = issueNonce(userId);
  assert.equal(consumeNonce('01OTHERUSER00000000000000', other.nonce), false);
  assert.equal(consumeNonce(userId, 'never-issued-nonce-value'), false);
});

test('verifyPopSignature accepts a valid Ed25519 signature over the register context', () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce} = issueNonce(userId);
  const {privateKey, rawPublic} = makeEd25519Keypair();
  const signature = signMessage({privateKey, userId, nonce});
  assert.equal(
    verifyPopSignature({popPublicKeyB64: rawPublic.toString('base64'), nonce, signatureB64: signature, userId}),
    true,
  );
});

test('verifyPopSignature rejects wrong-user, wrong-nonce and tampered signatures', () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce} = issueNonce(userId);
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

test('verifyPopSignature accepts base64url-encoded signatures', () => {
  const userId = '01TESTUSER000000000000000';
  const {nonce} = issueNonce(userId);
  const {privateKey, rawPublic} = makeEd25519Keypair();
  const signature = signMessage({privateKey, userId, nonce})
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(
    verifyPopSignature({popPublicKeyB64: rawPublic.toString('base64'), nonce, signatureB64: signature, userId}),
    true,
  );
});
