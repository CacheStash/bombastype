/**
 * Pure Deterministic State Machine for Buyer/Admin Authentication & Order-Key Recovery
 * Prevents double-submit race conditions, handles timeout/abort cleanup, and eliminates impossible states.
 */

export type UserAuthState =
  | { status: 'idle' }
  | { status: 'authenticating' }
  | { status: 'recovering' }
  | { status: 'redirecting' }
  | { status: 'error'; message: string; code?: string };

export type UserAuthEvent =
  | { type: 'SUBMIT' }
  | { type: 'START_RECOVERY' }
  | { type: 'AUTH_SUCCESS' }
  | { type: 'AUTH_FAILURE'; message: string; code?: string }
  | { type: 'CLEAR_ERROR' }
  | { type: 'RESET' };

export const initialUserAuthState: UserAuthState = { status: 'idle' };

export function isAuthBusy(state: UserAuthState): boolean {
  return (
    state.status === 'authenticating' ||
    state.status === 'recovering' ||
    state.status === 'redirecting'
  );
}

export function userAuthReducer(
  state: UserAuthState,
  event: UserAuthEvent
): UserAuthState {
  switch (event.type) {
    case 'SUBMIT':
      if (isAuthBusy(state)) return state;
      return { status: 'authenticating' };

    case 'START_RECOVERY':
      if (state.status !== 'authenticating') return state;
      return { status: 'recovering' };

    case 'AUTH_SUCCESS':
      if (state.status !== 'authenticating' && state.status !== 'recovering') return state;
      return { status: 'redirecting' };

    case 'AUTH_FAILURE':
      return {
        status: 'error',
        message: event.message,
        code: event.code
      };

    case 'CLEAR_ERROR':
      return state.status === 'error' ? { status: 'idle' } : state;

    case 'RESET':
      return initialUserAuthState;

    default:
      return state;
  }
}
