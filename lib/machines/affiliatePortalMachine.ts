/**
 * Pure Deterministic State Machine for Affiliate Portal (Dashboard Load, PayPal Payout Modal, Settings Save)
 * Prevents double-payout race conditions, eliminates impossible modal/banner states,
 * and provides Safari/iOS Private Browsing-safe storage helpers.
 */

export interface WithdrawReceipt {
  grossAmount: number;
  feeAmount: number;
  netAmount: number;
  receiver: string;
  batchId: string;
}

export type PortalLoadPhase =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

export type WithdrawModalPhase =
  | { status: 'closed' }
  | { status: 'open'; error?: string }
  | { status: 'submitting' }
  | { status: 'success'; receipt: WithdrawReceipt };

export type SettingsSavePhase =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'success'; message: string }
  | { status: 'error'; message: string };

export interface AffiliatePortalMachineState {
  loadPhase: PortalLoadPhase;
  withdrawPhase: WithdrawModalPhase;
  settingsPhase: SettingsSavePhase;
}

export type AffiliatePortalMachineEvent =
  | { type: 'LOAD_START'; silent?: boolean }
  | { type: 'LOAD_SUCCESS' }
  | { type: 'LOAD_ERROR'; message: string }
  | { type: 'OPEN_WITHDRAW_MODAL' }
  | { type: 'CLOSE_WITHDRAW_MODAL' }
  | { type: 'WITHDRAW_SUBMIT' }
  | { type: 'WITHDRAW_SUCCESS'; receipt: WithdrawReceipt }
  | { type: 'WITHDRAW_ERROR'; message: string }
  | { type: 'SETTINGS_SAVE_START' }
  | { type: 'SETTINGS_SAVE_SUCCESS'; message: string }
  | { type: 'SETTINGS_SAVE_ERROR'; message: string }
  | { type: 'SETTINGS_RESET_FEEDBACK' };

export const initialAffiliatePortalState: AffiliatePortalMachineState = {
  loadPhase: { status: 'loading' },
  withdrawPhase: { status: 'closed' },
  settingsPhase: { status: 'idle' }
};

export function affiliatePortalReducer(
  state: AffiliatePortalMachineState,
  event: AffiliatePortalMachineEvent
): AffiliatePortalMachineState {
  switch (event.type) {
    case 'LOAD_START':
      return {
        ...state,
        loadPhase: event.silent && state.loadPhase.status === 'ready'
          ? state.loadPhase
          : { status: 'loading' }
      };

    case 'LOAD_SUCCESS':
      return { ...state, loadPhase: { status: 'ready' } };

    case 'LOAD_ERROR':
      return { ...state, loadPhase: { status: 'error', message: event.message } };

    case 'OPEN_WITHDRAW_MODAL':
      if (state.withdrawPhase.status === 'submitting') return state;
      return { ...state, withdrawPhase: { status: 'open' } };

    case 'CLOSE_WITHDRAW_MODAL':
      // Never allow closing modal while a PayPal payout request is in-flight
      if (state.withdrawPhase.status === 'submitting') return state;
      return { ...state, withdrawPhase: { status: 'closed' } };

    case 'WITHDRAW_SUBMIT':
      // Strict guard against duplicate PayPal payout clicks
      if (state.withdrawPhase.status !== 'open') return state;
      return { ...state, withdrawPhase: { status: 'submitting' } };

    case 'WITHDRAW_SUCCESS':
      return {
        ...state,
        withdrawPhase: { status: 'success', receipt: event.receipt }
      };

    case 'WITHDRAW_ERROR':
      return {
        ...state,
        withdrawPhase: { status: 'open', error: event.message }
      };

    case 'SETTINGS_SAVE_START':
      if (state.settingsPhase.status === 'saving') return state;
      return { ...state, settingsPhase: { status: 'saving' } };

    case 'SETTINGS_SAVE_SUCCESS':
      return {
        ...state,
        settingsPhase: { status: 'success', message: event.message }
      };

    case 'SETTINGS_SAVE_ERROR':
      return {
        ...state,
        settingsPhase: { status: 'error', message: event.message }
      };

    case 'SETTINGS_RESET_FEEDBACK':
      return { ...state, settingsPhase: { status: 'idle' } };

    default:
      return state;
  }
}

/**
 * Safari/iOS Private Browsing-safe localStorage wrappers
 */
export function safeStorageGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch (err) {
    console.warn(`[AffiliatePortal] localStorage.getItem(${key}) unavailable:`, err);
    return null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch (err) {
    console.warn(`[AffiliatePortal] localStorage.setItem(${key}) unavailable:`, err);
  }
}
