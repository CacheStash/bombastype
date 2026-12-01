/**
 * Pure Deterministic State Machine for User Communication / Support Mailbox
 * Eliminates impossible view states (compose + detail overlap), guards async race conditions,
 * and replaces silent errors with explicit error/retry transitions.
 */

export type MailboxTab = 'inbox' | 'sent';

export interface MailboxMessage {
  id: string;
  sender_id?: string | null;
  recipient_id?: string | null;
  subject: string;
  content: string;
  message_type?: string;
  is_read?: boolean;
  is_actually_read?: boolean;
  created_at: string;
}

export type MailboxView =
  | { mode: 'list' }
  | { mode: 'compose' }
  | { mode: 'detail'; message: MailboxMessage };

export type FetchPhase =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

export type SendPhase =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'success'; message: string }
  | { status: 'error'; message: string };

export interface MessagesMachineState {
  tab: MailboxTab;
  currentPage: number;
  view: MailboxView;
  fetchPhase: FetchPhase;
  sendPhase: SendPhase;
  messages: MailboxMessage[];
  unreadCount: number;
  totalCount: number;
}

export type MessagesMachineEvent =
  | { type: 'SWITCH_TAB'; tab: MailboxTab }
  | { type: 'SET_PAGE'; page: number }
  | { type: 'OPEN_COMPOSE' }
  | { type: 'CLOSE_COMPOSE' }
  | { type: 'OPEN_DETAIL'; message: MailboxMessage }
  | { type: 'CLOSE_DETAIL' }
  | { type: 'FETCH_START'; silent?: boolean }
  | { type: 'FETCH_SUCCESS'; messages: MailboxMessage[]; unreadCount: number; totalCount: number }
  | { type: 'FETCH_ERROR'; message: string }
  | { type: 'SEND_START' }
  | { type: 'SEND_SUCCESS'; message: string }
  | { type: 'SEND_ERROR'; message: string }
  | { type: 'CLEAR_FEEDBACK' }
  | { type: 'REMOVE_MESSAGE_OPTIMISTIC'; id: string };

export const initialMessagesMachineState: MessagesMachineState = {
  tab: 'inbox',
  currentPage: 0,
  view: { mode: 'list' },
  fetchPhase: { status: 'loading' },
  sendPhase: { status: 'idle' },
  messages: [],
  unreadCount: 0,
  totalCount: 0
};

export function messagesMachineReducer(
  state: MessagesMachineState,
  event: MessagesMachineEvent
): MessagesMachineState {
  switch (event.type) {
    case 'SWITCH_TAB':
      if (state.tab === event.tab && state.view.mode === 'list') return state;
      return {
        ...state,
        tab: event.tab,
        currentPage: 0,
        view: { mode: 'list' },
        sendPhase: { status: 'idle' }
      };

    case 'SET_PAGE':
      return {
        ...state,
        currentPage: Math.max(0, event.page)
      };

    case 'OPEN_COMPOSE':
      return {
        ...state,
        view: { mode: 'compose' },
        sendPhase: { status: 'idle' }
      };

    case 'CLOSE_COMPOSE':
      return {
        ...state,
        view: { mode: 'list' },
        sendPhase: { status: 'idle' }
      };

    case 'OPEN_DETAIL':
      return {
        ...state,
        view: { mode: 'detail', message: event.message },
        sendPhase: { status: 'idle' }
      };

    case 'CLOSE_DETAIL':
      return {
        ...state,
        view: { mode: 'list' },
        sendPhase: { status: 'idle' }
      };

    case 'FETCH_START':
      return {
        ...state,
        fetchPhase: event.silent && state.fetchPhase.status === 'ready'
          ? state.fetchPhase
          : { status: 'loading' }
      };

    case 'FETCH_SUCCESS':
      return {
        ...state,
        fetchPhase: { status: 'ready' },
        messages: event.messages,
        unreadCount: event.unreadCount,
        totalCount: event.totalCount
      };

    case 'FETCH_ERROR':
      return {
        ...state,
        fetchPhase: { status: 'error', message: event.message }
      };

    case 'SEND_START':
      if (state.sendPhase.status === 'sending') return state;
      return {
        ...state,
        sendPhase: { status: 'sending' }
      };

    case 'SEND_SUCCESS':
      return {
        ...state,
        view: { mode: 'list' },
        sendPhase: { status: 'success', message: event.message }
      };

    case 'SEND_ERROR':
      return {
        ...state,
        sendPhase: { status: 'error', message: event.message }
      };

    case 'CLEAR_FEEDBACK':
      return {
        ...state,
        sendPhase: { status: 'idle' }
      };

    case 'REMOVE_MESSAGE_OPTIMISTIC':
      return {
        ...state,
        messages: state.messages.filter(m => m.id !== event.id),
        view:
          state.view.mode === 'detail' && state.view.message.id === event.id
            ? { mode: 'list' }
            : state.view
      };

    default:
      return state;
  }
}
