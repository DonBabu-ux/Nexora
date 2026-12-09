import {NativeModules, Platform} from 'react-native';

const LINK: any = (NativeModules as any).NexoraVpn;

export const vpn = {
  available(): boolean { return Platform.OS === 'android' && !!LINK; },
  async generateKeyPair(): Promise<{privateKey: string; publicKey: string}> {
    if (!this.available()) throw new Error('VPN native module not available');
    return LINK.generateKeyPair();
  },
  async prepare() { return LINK?.prepare(); },
  async connect(config: string) { return LINK?.connect(config); },
  async disconnect() { return LINK?.disconnect(); },
  async getStatus(): Promise<{state?: string; running?: boolean}> { return LINK?.getStatus(); },
};
