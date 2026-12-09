import {NativeModules, Platform} from 'react-native';

const LINK = NativeModules.NexoraVpn;

export const vpn = {
  available() { return Platform.OS === 'android' && !!LINK; },
  async generateKeyPair() {
    if (!this.available()) throw new Error('VPN native module not available');
    return LINK.generateKeyPair();
  },
  async prepare() { return LINK?.prepare(); },
  async connect(config) { return LINK?.connect(config); },
  async disconnect() { return LINK?.disconnect(); },
  async getStatus() { return LINK?.getStatus(); },
};
