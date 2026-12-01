/**
 * Pure Deterministic State Machine for Account Profile & Security Settings
 * Eliminates scattered loading/success/error booleans for profile & password flows,
 * prevents impossible states, and guards against concurrent submits.
 */

export type AsyncLoadPhase =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

export type ProfileSavePhase =
  | { status: 'idle' }
  | { status: 'validating_email' }
  | { status: 'saving' }
  | { status: 'success'; message: string }
  | { status: 'error'; message: string };

export type PasswordSavePhase =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'success'; message: string }
  | { status: 'error'; message: string };

export interface AccountSettingsMachineState {
  loadPhase: AsyncLoadPhase;
  profilePhase: ProfileSavePhase;
  passwordPhase: PasswordSavePhase;
}

export type AccountSettingsMachineEvent =
  | { type: 'LOAD_START' }
  | { type: 'LOAD_SUCCESS' }
  | { type: 'LOAD_ERROR'; message: string }
  | { type: 'PROFILE_VALIDATE_EMAIL' }
  | { type: 'PROFILE_SAVE_START' }
  | { type: 'PROFILE_SAVE_SUCCESS'; message: string }
  | { type: 'PROFILE_SAVE_ERROR'; message: string }
  | { type: 'PROFILE_RESET_FEEDBACK' }
  | { type: 'PASSWORD_SAVE_START' }
  | { type: 'PASSWORD_SAVE_SUCCESS'; message: string }
  | { type: 'PASSWORD_SAVE_ERROR'; message: string }
  | { type: 'PASSWORD_RESET_FEEDBACK' };

export const initialAccountSettingsState: AccountSettingsMachineState = {
  loadPhase: { status: 'loading' },
  profilePhase: { status: 'idle' },
  passwordPhase: { status: 'idle' }
};

export function accountSettingsReducer(
  state: AccountSettingsMachineState,
  event: AccountSettingsMachineEvent
): AccountSettingsMachineState {
  switch (event.type) {
    case 'LOAD_START':
      return { ...state, loadPhase: { status: 'loading' } };

    case 'LOAD_SUCCESS':
      return { ...state, loadPhase: { status: 'ready' } };

    case 'LOAD_ERROR':
      return { ...state, loadPhase: { status: 'error', message: event.message } };

    case 'PROFILE_VALIDATE_EMAIL':
      if (state.profilePhase.status === 'validating_email' || state.profilePhase.status === 'saving') {
        return state;
      }
      return { ...state, profilePhase: { status: 'validating_email' } };

    case 'PROFILE_SAVE_START':
      if (state.profilePhase.status === 'saving') return state;
      return { ...state, profilePhase: { status: 'saving' } };

    case 'PROFILE_SAVE_SUCCESS':
      return { ...state, profilePhase: { status: 'success', message: event.message } };

    case 'PROFILE_SAVE_ERROR':
      return { ...state, profilePhase: { status: 'error', message: event.message } };

    case 'PROFILE_RESET_FEEDBACK':
      return { ...state, profilePhase: { status: 'idle' } };

    case 'PASSWORD_SAVE_START':
      if (state.passwordPhase.status === 'saving') return state;
      return { ...state, passwordPhase: { status: 'saving' } };

    case 'PASSWORD_SAVE_SUCCESS':
      return { ...state, passwordPhase: { status: 'success', message: event.message } };

    case 'PASSWORD_SAVE_ERROR':
      return { ...state, passwordPhase: { status: 'error', message: event.message } };

    case 'PASSWORD_RESET_FEEDBACK':
      return { ...state, passwordPhase: { status: 'idle' } };

    default:
      return state;
  }
}
