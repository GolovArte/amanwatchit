import { useEffect, useRef } from 'react';

const MODAL_STACK_KEY = '__amanModalStack';
const SESSION_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let nextModalSeq = 0;

let pendingBackCount = 0;
let flushScheduled = false;
const dismissedTokens = new Set<string>();
const pendingPushQueue: Array<() => void> = [];

function readModalStack(state: unknown): string[] {
  if (!state || typeof state !== 'object') return [];
  const raw = (state as Record<string, unknown>)[MODAL_STACK_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

function flushPendingPushes(): void {
  if (pendingBackCount > 0 || flushScheduled) return;
  while (pendingPushQueue.length > 0) {
    const task = pendingPushQueue.shift();
    task?.();
  }
}

function triggerHistoryGoBack(steps: number): void {
  if (steps <= 0) {
    flushPendingPushes();
    return;
  }
  pendingBackCount += 1;
  let settled = false;

  const finish = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('popstate', finish);
    window.clearTimeout(fallbackTimer);
    pendingBackCount = Math.max(0, pendingBackCount - 1);
    if (pendingBackCount === 0) {
      if (dismissedTokens.size > 0) {
        scheduleDismissedFlush();
      } else {
        flushPendingPushes();
      }
    }
  };

  const fallbackTimer = window.setTimeout(finish, 150);
  window.addEventListener('popstate', finish);
  if (steps === 1) {
    window.history.back();
  } else {
    window.history.go(-steps);
  }
}

function flushDismissedTokens(): void {
  flushScheduled = false;
  if (typeof window === 'undefined') {
    dismissedTokens.clear();
    return;
  }
  if (pendingBackCount > 0) {
    return;
  }

  const activeStack = readModalStack(window.history.state);

  // Drop stale dismissed tokens that are no longer in the active history stack
  // (e.g. when the user navigated away via an in-modal link).
  for (const token of Array.from(dismissedTokens)) {
    if (!activeStack.includes(token)) {
      dismissedTokens.delete(token);
    }
  }

  // Count how many consecutive tokens at the top of the stack have been dismissed.
  let stepsToPop = 0;
  for (let idx = activeStack.length - 1; idx >= 0; idx -= 1) {
    if (dismissedTokens.has(activeStack[idx])) {
      stepsToPop += 1;
    } else {
      break;
    }
  }

  if (stepsToPop > 0) {
    for (let i = 0; i < stepsToPop; i += 1) {
      dismissedTokens.delete(activeStack[activeStack.length - 1 - i]);
    }
    triggerHistoryGoBack(stepsToPop);
    return;
  }

  flushPendingPushes();
}

function scheduleDismissedFlush(): void {
  if (flushScheduled) return;
  flushScheduled = true;
  queueMicrotask(flushDismissedTokens);
}

export interface ModalBackNavigationOptions {
  /**
   * When true, pressing the browser/mobile Back button will NOT invoke `onClose`
   * and will immediately re-push the modal history entry so the modal remains locked.
   */
  locked?: boolean;
}

/**
 * Integrates a modal or full-screen title card with browser/mobile system Back navigation.
 *
 * - When `isOpen` becomes true, pushes a same-URL history entry tagged with a unique token
 *   while preserving React Router's existing `window.history.state` (`idx`, `key`, `usr`).
 * - Pressing the mobile Back button or edge swipe-back pops the modal entry and invokes
 *   `onClose` without leaving the current page (unless `options.locked` is true).
 * - Closing programmatically (X button, backdrop click, Escape) cleans up dismissed modal
 *   history entries via batched `history.back()` / `history.go(-n)`. If the user navigated
 *   away via a link inside the modal, the token is no longer on the stack so navigation is
 *   left untouched.
 * - Supports nested and simultaneously closing modals (e.g. a bet dialog on top of a title
 *   detail card) in LIFO order.
 */
export function useModalBackNavigation(
  isOpen: boolean,
  onClose: () => void,
  options?: ModalBackNavigationOptions
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const lockedRef = useRef(Boolean(options?.locked));
  lockedRef.current = Boolean(options?.locked);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const token = `${SESSION_ID}:${++nextModalSeq}`;
    let cancelled = false;
    let hasPushed = false;
    let closedByPopstate = false;
    let listenerAttached = false;

    const pushStateForToken = () => {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>)
          : {};
      const prevStack = readModalStack(currentState);
      if (prevStack.includes(token)) {
        hasPushed = true;
        return;
      }

      window.history.pushState(
        {
          ...currentState,
          [MODAL_STACK_KEY]: [...prevStack, token],
        },
        '',
        window.location.href
      );
      hasPushed = true;
    };

    const handlePopState = () => {
      if (!hasPushed || cancelled) return;
      const activeStack = readModalStack(window.history.state);
      if (!activeStack.includes(token)) {
        if (lockedRef.current) {
          pushStateForToken();
          return;
        }
        closedByPopstate = true;
        onCloseRef.current();
        if (dismissedTokens.size > 0) {
          scheduleDismissedFlush();
        }
      }
    };

    const pushModalEntry = () => {
      if (cancelled || hasPushed) return;
      pushStateForToken();
      if (!listenerAttached) {
        listenerAttached = true;
        window.addEventListener('popstate', handlePopState);
      }
    };

    if (pendingBackCount > 0 || flushScheduled) {
      pendingPushQueue.push(pushModalEntry);
    } else {
      pushModalEntry();
    }

    return () => {
      cancelled = true;
      if (listenerAttached) {
        listenerAttached = false;
        window.removeEventListener('popstate', handlePopState);
      }
      if (hasPushed && !closedByPopstate) {
        dismissedTokens.add(token);
        scheduleDismissedFlush();
      }
    };
  }, [isOpen]);
}
