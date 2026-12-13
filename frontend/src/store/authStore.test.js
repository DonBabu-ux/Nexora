let mockMem = {};

jest.mock('../lib/storage', () => ({
  storage: {
    getUser: async () => mockMem.user ?? null,
    getAccess: async () => mockMem.access ?? null,
    getGuest: async () => mockMem.guest ?? null,
    setSession: async ({user, accessToken, refreshToken}) => {
      if (user) mockMem.user = user;
      if (accessToken) mockMem.access = accessToken;
      if (refreshToken) mockMem.refresh = refreshToken;
    },
    setGuest: async (guest) => {
      mockMem.guest = guest;
    },
    clearGuest: async () => {
      delete mockMem.guest;
    },
    clear: async () => {
      mockMem = {};
    },
  },
}));

const {useAuthStore} = require('./authStore');

function resetStore() {
  useAuthStore.setState({user: null, accessToken: null, guest: null, mode: null, hydrated: false});
}

describe('authStore guest session', () => {
  beforeEach(() => {
    mockMem = {};
    resetStore();
  });

  test('enterGuest creates a persisted local guest session', async () => {
    await useAuthStore.getState().enterGuest();
    const state = useAuthStore.getState();
    expect(state.mode).toBe('guest');
    expect(state.accessToken).toBeNull();
    expect(state.guest?.id).toMatch(/^guest_/);
    expect(mockMem.guest?.id).toBe(state.guest.id);
  });

  test('hydrate restores guest mode when no account token exists', async () => {
    mockMem = {guest: {id: 'guest_test', createdAt: '2026-12-13T00:00:00.000Z'}};
    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState().mode).toBe('guest');
  });

  test('account sign-in supersedes and clears the guest session', async () => {
    await useAuthStore.getState().enterGuest();
    await useAuthStore.getState().setSession({
      user: {id: 'u1', email: 'a@b.co'},
      accessToken: 'token-1',
      refreshToken: 'refresh-1',
    });
    const state = useAuthStore.getState();
    expect(state.mode).toBe('account');
    expect(state.guest).toBeNull();
    expect(mockMem.guest).toBeUndefined();
    expect(mockMem.access).toBe('token-1');
  });
});
