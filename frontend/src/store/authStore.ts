import {create} from 'zustand';
import {storage, type GuestSession, type StoredUser} from '../lib/storage';

export type SessionMode = 'account' | 'guest' | null;

type AuthState = {
  user: StoredUser;
  accessToken: string | null;
  guest: GuestSession | null;
  mode: SessionMode;
  hydrated: boolean;
  setSession: (s: {user?: StoredUser; accessToken?: string; refreshToken?: string}) => Promise<void>;
  enterGuest: () => Promise<void>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
};

function newGuestSession(): GuestSession {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return {
    id: `guest_${timePart}_${randomPart}`,
    createdAt: new Date().toISOString(),
  };
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  guest: null,
  mode: null,
  hydrated: false,
  setSession: async ({user, accessToken, refreshToken}) => {
    await storage.setSession({user, accessToken, refreshToken});
    // A real account session supersedes any local guest session on this
    // install. The legacy account storage keys are intentionally unchanged.
    await storage.clearGuest();
    set((st) => ({
      user: user ?? st.user,
      accessToken: accessToken ?? st.accessToken,
      guest: null,
      mode: 'account',
    }));
  },
  enterGuest: async () => {
    const guest = newGuestSession();
    await storage.clear();
    await storage.setGuest(guest);
    set({user: null, accessToken: null, guest, mode: 'guest'});
  },
  logout: async () => {
    await storage.clear();
    set({user: null, accessToken: null, guest: null, mode: null});
  },
  hydrate: async () => {
    const [user, accessToken, guest] = await Promise.all([
      storage.getUser(),
      storage.getAccess(),
      storage.getGuest(),
    ]);
    set({
      user,
      accessToken,
      guest: accessToken ? null : guest,
      mode: accessToken ? 'account' : (guest ? 'guest' : null),
      hydrated: true,
    });
  },
}));
