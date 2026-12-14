import AsyncStorage from '@react-native-async-storage/async-storage';
import {NativeModules, Platform} from 'react-native';

const LINK: any = (NativeModules as any).NexoraVpn;

const K = {
  access: 'nexora_access',
  refresh: 'nexora_refresh',
  user: 'nexora_user',
  guest: 'kenya_konnect_guest_session',
} as const;

export type StoredUser = {
  id?: string;
  email?: string;
  displayName?: string;
  planTier?: string;
  role?: string;
} | null;

export type GuestSession = {
  id: string;
  createdAt: string;
};

// Sensitive auth tokens are stored via the Android Keystore-backed native
// secret store (VpnModule.storeSecret/getSecret) when available. This keeps
// them out of plain AsyncStorage on Android. On non-Android / when the native
// module is unavailable, we fall back to AsyncStorage (best effort) — never
// log or expose values.
async function setSecure(key: string, value: string) {
  if (Platform.OS === 'android' && LINK && typeof LINK.storeSecret === 'function') {
    await LINK.storeSecret(key, value);
    await AsyncStorage.removeItem(key).catch(() => {}); // remove legacy plaintext copy
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function getSecure(key: string): Promise<string | null> {
  if (Platform.OS === 'android' && LINK && typeof LINK.getSecret === 'function') {
    const v = await LINK.getSecret(key);
    if (typeof v === 'string' && v) return v;
    // migrate legacy plaintext value (one-time) into secure store
    const legacy = await AsyncStorage.getItem(key);
    if (legacy) {
      try { await LINK.storeSecret(key, legacy); await AsyncStorage.removeItem(key); } catch { /* keep legacy readable */ }
      return legacy;
    }
    return null;
  }
  return AsyncStorage.getItem(key);
}

async function delSecure(key: string) {
  if (Platform.OS === 'android' && LINK && typeof LINK.deleteSecret === 'function') {
    await LINK.deleteSecret(key).catch(() => {});
  }
  await AsyncStorage.removeItem(key).catch(() => {});
}

export const storage = {
  async getAccess(): Promise<string | null> { return getSecure(K.access); },
  async getRefresh(): Promise<string | null> { return getSecure(K.refresh); },
  async getUser(): Promise<StoredUser> {
    const v = await AsyncStorage.getItem(K.user);
    try { return v ? (JSON.parse(v) as StoredUser) : null; } catch { return null; }
  },
  async setSession({accessToken, refreshToken, user}: {accessToken?: string; refreshToken?: string; user?: StoredUser}) {
    const ops: Promise<void>[] = [];
    if (accessToken) ops.push(setSecure(K.access, accessToken));
    if (refreshToken) ops.push(setSecure(K.refresh, refreshToken));
    if (user) ops.push(AsyncStorage.setItem(K.user, JSON.stringify(user)));
    await Promise.all(ops);
  },
  async setTokens(access: string, refresh: string) {
    await Promise.all([setSecure(K.access, access), setSecure(K.refresh, refresh)]);
  },
  async getGuest(): Promise<GuestSession | null> {
    const v = await AsyncStorage.getItem(K.guest);
    try { return v ? (JSON.parse(v) as GuestSession) : null; } catch { return null; }
  },
  async setGuest(guest: GuestSession) {
    await AsyncStorage.setItem(K.guest, JSON.stringify(guest));
  },
  async clearGuest() { await AsyncStorage.removeItem(K.guest); },
  async clearTokens() { await Promise.all([delSecure(K.access), delSecure(K.refresh)]); },
  async clearUser() { await AsyncStorage.removeItem(K.user); },
  async clear() { await Promise.all([delSecure(K.access), delSecure(K.refresh), AsyncStorage.multiRemove([K.user, K.guest])]); },
  async clearAll() { await this.clear(); },
};
