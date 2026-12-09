import AsyncStorage from '@react-native-async-storage/async-storage';

const K = {access: 'nexora_access', refresh: 'nexora_refresh', user: 'nexora_user'} as const;

export type StoredUser = { id?: string; email?: string; planTier?: string; role?: string } | null;

export const storage = {
  async getAccess(): Promise<string | null> { return AsyncStorage.getItem(K.access); },
  async getRefresh(): Promise<string | null> { return AsyncStorage.getItem(K.refresh); },
  async getUser(): Promise<StoredUser> {
    const v = await AsyncStorage.getItem(K.user);
    try { return v ? (JSON.parse(v) as StoredUser) : null; } catch { return null; }
  },
  async setSession({accessToken, refreshToken, user}: {accessToken?: string; refreshToken?: string; user?: StoredUser}) {
    const ops: Promise<void>[] = [];
    if (accessToken) ops.push(AsyncStorage.setItem(K.access, accessToken));
    if (refreshToken) ops.push(AsyncStorage.setItem(K.refresh, refreshToken));
    if (user) ops.push(AsyncStorage.setItem(K.user, JSON.stringify(user)));
    await Promise.all(ops);
  },
  async clear() { await AsyncStorage.multiRemove(Object.values(K)); },
};
