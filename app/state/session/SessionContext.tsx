/**
 * MindBridge session — split-context provider + hooks.
 *
 * Split-context pattern (StateContext + DispatchContext separately) so
 * components consuming only `dispatch` never re-render when state
 * changes. `dispatch` from useReducer is React-guaranteed stable; no
 * useMemo wrapping needed.
 *
 * Per React 19 + RN 0.85 canonical pattern (reactjs.dev
 * "useReducer Hook with TypeScript Types" — split contexts pattern).
 *
 * Usage:
 *   const state = useSessionState();
 *   const dispatch = useSessionDispatch();
 *   dispatch({ type: 'SET_LIKERT', scale: 'phq9', index: 4, value: 2 });
 */

import React, {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react';
import { sessionReducer } from './reducer';
import { type SessionState, type SessionAction, INITIAL_STATE } from './types';

const SessionStateContext = createContext<SessionState | null>(null);
const SessionDispatchContext = createContext<Dispatch<SessionAction> | null>(null);

export const useSessionState = (): SessionState => {
  const ctx = useContext(SessionStateContext);
  if (ctx === null) {
    throw new Error('useSessionState must be used inside <SessionProvider>');
  }
  return ctx;
};

export const useSessionDispatch = (): Dispatch<SessionAction> => {
  const ctx = useContext(SessionDispatchContext);
  if (ctx === null) {
    throw new Error('useSessionDispatch must be used inside <SessionProvider>');
  }
  return ctx;
};

type SessionProviderProps = {
  children: ReactNode;
  initialState?: SessionState;
};

export const SessionProvider = ({ children, initialState }: SessionProviderProps) => {
  const [state, dispatch] = useReducer(sessionReducer, initialState ?? INITIAL_STATE);
  return (
    <SessionDispatchContext.Provider value={dispatch}>
      <SessionStateContext.Provider value={state}>
        {children}
      </SessionStateContext.Provider>
    </SessionDispatchContext.Provider>
  );
};
