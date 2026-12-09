import {create} from 'zustand';

export type VpnState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'BLOCKED_FAIL_CLOSED' | 'ERROR' | 'UNKNOWN';

type State = {
  state: VpnState;
  sessionId: string | null;
  lastError: string | null;
  setState: (s: VpnState) => void;
  setSessionId: (id: string | null) => void;
  setError: (e: string | null) => void;
};

export const useVpnStore = create<State>((set) => ({
  state: 'DISCONNECTED',
  sessionId: null,
  lastError: null,
  setState: (state) => set({state}),
  setSessionId: (sessionId) => set({sessionId}),
  setError: (lastError) => set({lastError}),
}));
