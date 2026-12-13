let mockRaw = null;

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => mockRaw,
  setItem: async (_key, value) => { mockRaw = value; },
  removeItem: async () => { mockRaw = null; },
  multiRemove: async () => { mockRaw = null; },
}));

const {
  nextSplash,
  EMPTY_SPLASH_STATE,
  MASTER_SPLASH_ID,
  ALTERNATIVE_SPLASH_IDS,
} = require('./splashSelection');

function seededRng(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('dynamic splash selection', () => {
  beforeEach(() => { mockRaw = null; });

  test('first-ever launch shows the master composition exactly once', () => {
    const first = nextSplash({...EMPTY_SPLASH_STATE}, seededRng(1));
    expect(first.id).toBe(MASTER_SPLASH_ID);
    expect(first.state.masterShown).toBe(true);
    const second = nextSplash(first.state, seededRng(2));
    expect(second.id).not.toBe(MASTER_SPLASH_ID);
    expect(ALTERNATIVE_SPLASH_IDS).toContain(second.id);
  });

  test('never immediately repeats and respects last-10 exclusion over many launches', () => {
    let state = {...EMPTY_SPLASH_STATE, masterShown: true};
    const rng = seededRng(42);
    const seen = [];
    for (let i = 0; i < 60; i += 1) {
      const r = nextSplash(state, rng);
      state = r.state;
      const last10 = seen.slice(-10);
      expect(last10).not.toContain(r.id);
      if (seen.length) expect(seen[seen.length - 1]).not.toBe(r.id);
      seen.push(r.id);
    }
    expect(new Set(seen).size).toBe(ALTERNATIVE_SPLASH_IDS.length);
  });

  test('pool reshuffles when exhausted without repeating the last splash', () => {
    const allButOne = ALTERNATIVE_SPLASH_IDS.slice(0, -1);
    const state = {
      masterShown: true,
      pool: [],
      history: [...allButOne],
    };
    const r = nextSplash(state, seededRng(7));
    const recent10 = new Set(allButOne.slice(-10));
    expect(recent10.has(r.id)).toBe(false);
    expect(r.id).not.toBe(allButOne[allButOne.length - 1]);
    // Eligible candidates were alt-01..alt-09 + alt-20 (10); one drawn, 9 remain.
    expect(r.state.pool.length).toBe(9);
    expect(r.state.history.length).toBe(10);
  });
});
