import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Dynamic splash selection (Batch 1).
 *
 * Rules: first-ever launch → master. Subsequent cold launches draw from a
 * shuffled pool of alternatives; the previous splash and (whenever the pool
 * allows) the last 10 used compositions are excluded. State persists
 * locally; everything works offline from prepackaged artwork.
 */

export const MASTER_SPLASH_ID = 'master';

export const ALTERNATIVE_SPLASH_IDS = [
  'alt-01-earth-space',
  'alt-02-tokyo-night',
  'alt-03-london-skyline',
  'alt-04-new-york-skyline',
  'alt-05-singapore-skyline',
  'alt-06-frankfurt',
  'alt-07-amsterdam',
  'alt-08-johannesburg',
  'alt-09-nairobi-sunset',
  'alt-10-global-routes',
  'alt-11-secure-pathways',
  'alt-12-encrypted-network',
  'alt-13-gateway-map',
  'alt-14-minimal-navy-pink',
  'alt-15-global-travel',
  'alt-16-connected-continents',
  'alt-17-shield-nodes',
  'alt-18-blue-atmosphere',
  'alt-19-kenya-global-tech',
  'alt-20-digital-grid',
] as const;

export type SplashState = {
  pool: string[];
  history: string[];
  masterShown: boolean;
};

const STORAGE_KEY = 'kenya_konnect_splash_state_v1';
const RECENT_EXCLUSION = 10;

export const EMPTY_SPLASH_STATE: SplashState = {pool: [], history: [], masterShown: false};

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Pure selection step (unit-tested). Returns the chosen id and next state.
 * Invariants: master only when never shown; chosen ≠ last used; chosen ∉
 * last-10 history whenever the alternative set makes that satisfiable.
 */
export function nextSplash(state: SplashState, rng: () => number = Math.random): {id: string; state: SplashState} {
  if (!state.masterShown) {
    return {id: MASTER_SPLASH_ID, state: {...state, masterShown: true}};
  }
  const recent = new Set(state.history.slice(-RECENT_EXCLUSION));
  const last = state.history[state.history.length - 1];
  let pool = state.pool.filter((id) => (ALTERNATIVE_SPLASH_IDS as readonly string[]).includes(id) && !recent.has(id) && id !== last);
  if (!pool.length) {
    const candidates = (ALTERNATIVE_SPLASH_IDS as readonly string[]).filter((id) => !recent.has(id) && id !== last);
    pool = shuffle(candidates.length ? candidates : [...ALTERNATIVE_SPLASH_IDS], rng);
  }
  const id = pool[pool.length - 1];
  const nextPool = pool.slice(0, -1);
  const history = [...state.history, id].slice(-RECENT_EXCLUSION);
  return {id, state: {pool: nextPool, history, masterShown: true}};
}

export async function loadSplashSelection(rng: () => number = Math.random): Promise<{id: string; state: SplashState}> {
  let state: SplashState = {...EMPTY_SPLASH_STATE};
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.pool) && Array.isArray(parsed.history)) {
        state = {
          pool: parsed.pool.filter((x: any) => typeof x === 'string'),
          history: parsed.history.filter((x: any) => typeof x === 'string'),
          masterShown: Boolean(parsed.masterShown),
        };
      }
    }
  } catch {
    state = {...EMPTY_SPLASH_STATE};
  }
  const result = nextSplash(state, rng);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(result.state));
  } catch {
    // Persistence is best-effort; selection still works this launch.
  }
  return result;
}
