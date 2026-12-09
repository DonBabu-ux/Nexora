import AsyncStorage from '@react-native-async-storage/async-storage';

const K = {access: 'nexora_access', refresh: 'nexora_refresh', user: 'nexora_user'};

export const storage = {
  async getAccess() { return AsyncStorage.getItem(K.access); },
  async getRefresh() { return AsyncStorage.getItem(K.refresh); },
  async getUser() {
    const v = await AsyncStorage.getItem(K.user);
    try { return v ? JSON.parse(v) : null; } catch { return null; }
  },
  async setSession({accessToken, refreshToken, user}) {
    const ops = [];
    if (accessToken) ops.push(AsyncStorage.setItem(K.access, accessToken));
    if (refreshToken) ops.push(AsyncStorage.setItem(K.refresh, refreshToken));
    if (user) ops.push(AsyncStorage.setItem(K.user, JSON.stringify(user)));
    await Promise.all(ops);
  },
  async clear() { await AsyncStorage.multiRemove(Object.values(K)); },
};
