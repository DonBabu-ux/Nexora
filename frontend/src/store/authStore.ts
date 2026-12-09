import {create} from 'zustand';
import {storage, type StoredUser} from '../lib/storage';

type AuthState = {
  user: StoredUser;
  accessToken: string | null;
  hydrated: boolean;
  setSession: (s: {user?: StoredUser; accessToken?: string; refreshToken?: string}) => Promise<void>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  hydrated: false,
  setSession: async ({user, accessToken, refreshToken}) => {
    await storage.setSession({user, accessToken, refreshToken});
    set((st) => ({user: user ?? st.user, accessToken: accessToken ?? st.accessToken}));
  },
  logout: async () => {
    await storage.clear();
    set({user: null, accessToken: null});
  },
  hydrate: async () => {
    const [user, accessToken] = await Promise.all([storage.getUser(), storage.getAccess()]);
    set({user, accessToken, hydrated: true});
  },
}));
