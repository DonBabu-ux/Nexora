// Pure byte/string encoding helpers for device registration.
// Deliberately dependency-free: React Native/Hermes does not guarantee
// Buffer or atob/btoa across versions, so base64 + UTF-8 are implemented
// here and unit-verified against Node's Buffer equivalents.

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP: Record<string, number> = {};
for (let i = 0; i < B64_ALPHABET.length; i++) B64_LOOKUP[B64_ALPHABET[i]] = i;

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    out += B64_ALPHABET[b0 >> 2];
    out += B64_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += hasB1 ? B64_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)] : '=';
    out += hasB2 ? B64_ALPHABET[b2 & 0x3f] : '=';
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean[i];
    const c1 = clean[i + 1];
    const c2 = clean[i + 2];
    const c3 = clean[i + 3];
    const v0 = B64_LOOKUP[c0] ?? 0;
    const v1 = B64_LOOKUP[c1] ?? 0;
    const v2 = c2 === '=' || c2 === undefined ? 0 : B64_LOOKUP[c2] ?? 0;
    const v3 = c3 === '=' || c3 === undefined ? 0 : B64_LOOKUP[c3] ?? 0;
    bytes.push(((v0 << 2) | (v1 >> 4)) & 0xff);
    if (c2 !== '=' && c2 !== undefined) bytes.push((((v1 & 0x0f) << 4) | (v2 >> 2)) & 0xff);
    if (c3 !== '=' && c3 !== undefined) bytes.push((((v2 & 0x03) << 6) | v3) & 0xff);
  }
  return Uint8Array.from(bytes);
}

export function utf8ToBytes(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let codePoint = text.charCodeAt(i);
    // Combine surrogate pairs.
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (codePoint < 0x80) {
      bytes.push(codePoint);
    } else if (codePoint < 0x800) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      bytes.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

/** Message the backend verifies in devices.service verifyPopSignature. */
export function popMessage(userId: string, nonce: string): string {
  return `nexora.device.register.v1:${userId}:${nonce}`;
}
