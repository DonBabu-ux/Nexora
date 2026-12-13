import {NativeModules, Platform} from 'react-native';

const LINK: any = (NativeModules as any).NexoraVpn;

export const vpn = {
  available(): boolean { return Platform.OS === 'android' && !!LINK; },
  async generateKeyPair(): Promise<{privateKey: string; publicKey: string}> {
    if (!this.available()) throw new Error('VPN native module not available');
    return LINK.generateKeyPair();
  },
  async prepare() { return LINK?.prepare(); },
  async openVpnSettings(): Promise<boolean> {
    if (!this.available() || typeof LINK.openVpnSettings !== 'function') throw new Error('VPN settings shortcut unavailable on this build');
    return LINK.openVpnSettings();
  },
  async connect(config: string) { return LINK?.connect(config); },
  async disconnect() { return LINK?.disconnect(); },
  async getStatus(): Promise<{state?: string; running?: boolean; rxBytes?: number; txBytes?: number; handshakeEpochMs?: number}> { return LINK?.getStatus(); },
  // Keystore-backed secret storage (native module). Values are encrypted
  // on-device; JS callers must treat secureGet absence (null) as "regenerate".
  async secureSet(key: string, value: string): Promise<boolean> {
    if (!this.available() || typeof LINK.secureSet !== 'function') throw new Error('Native secure store unavailable');
    return LINK.secureSet(key, value);
  },
  async secureGet(key: string): Promise<string | null> {
    if (!this.available() || typeof LINK.secureGet !== 'function') return null;
    return LINK.secureGet(key);
  },
  async secureDelete(key: string): Promise<void> {
    if (!this.available() || typeof LINK.secureDelete !== 'function') return;
    await LINK.secureDelete(key);
  },
};
