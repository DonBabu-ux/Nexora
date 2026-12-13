// Minimal local typings for the tweetnacl API surface used by Kenya Konnect
// (Ed25519 signing for device proof-of-possession). tweetnacl 1.x ships
// without bundled types in every distribution, so we declare what we use.
declare module 'tweetnacl' {
  export interface KeyPair {
    publicKey: Uint8Array;
    secretKey: Uint8Array;
  }
  export interface DetachedSign {
    (message: Uint8Array, secretKey: Uint8Array): Uint8Array;
    verify(message: Uint8Array, signature: Uint8Array, publicKey: Uint8Array): boolean;
  }
  export interface Sign {
    keyPair(): KeyPair;
    detached: DetachedSign;
  }
  const nacl: {sign: Sign};
  export default nacl;
}
