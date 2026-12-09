import { useEffect, useRef } from 'react';

const MODAL_STACK_KEY = '__amanModalStack';
const SESSION_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let nextModalSeq = 0;

let pendingBackCount = 0;
const pendingPushQueue: Array<() => void> = [];

function readModalStack(state: unknown): string[] {
  if (!state || typeof state !== 'object') return [];
  const raw = (state as Record<string, unknown>)[MODAL_STACK_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

function flushPendingPushes(): void {
  if (pendingBackCount > 0) return;
  while (pendingPushQueue.length > 0) {
    const task = pendingPushQueue.shift();
    task?.();
  }
}

function triggerHistoryBack(): void {
  pendingBackCount += 1;
  let settled = false;

  const finish = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener('popstate', finish);
    window.clearTimeout(fallbackTimer);
    pendingBackCount = Math.max(0, pendingBackCount - 1);
    flushPendingPushes();
  };

  const fallbackTimer = window.setTimeout(finish, 120);
  window.addEventListener('popstate', finish);
  window.history.back();
}

/**
 * Integrates a modal or full-screen title card with browser/mobile system Back navigation.
 *
 * - When `isOpen` becomes true, pushes a same-URL history entry tagged with a unique token
 *   while preserving React Router's existing `window.history.state` (`idx`, `key`, `usr`).
 * - Pressing the mobile Back button or edge swipe-back pops the modal entry and invokes
 *   `onClose` without leaving the current page.
 * - Closing programmatically (X button, backdrop click, Escape) cleans up the top modal
 *   history entry via `history.back()`. If the user navigated away via a link inside the
 *   modal, the token is no longer on top so navigation is left untouched.
 * - Supports nested modals (e.g. a bet dialog on top of a title detail card) in LIFO order.
 */
export function useModalBackNavigation(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const token = `${SESSION_ID}:${++nextModalSeq}`;
    let cancelled = false;
    let hasPushed = false;
    let closedByPopstate = false;

    const handlePopState = () => {
      if (!hasPushed || cancelled) return;
      const activeStack = readModalStack(window.history.state);
      if (!activeStack.includes(token)) {
        closedByPopstate = true;
        onCloseRef.current();
      }
    };

    const pushModalEntry = () => {
      if (cancelled || hasPushed) return;
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>)
          : {};
      const prevStack = readModalStack(currentState);

      window.history.pushState(
        {
          ...currentState,
          [MODAL_STACK_KEY]: [...prevStack, token],
        },
        '',
        window.location.href
      );
      hasPushed = true;
      window.addEventListener('popstate', handlePopState);
    };

    if (pendingBackCount > 0) {
      pendingPushQueue.push(pushModalEntry);
    } else {
      pushModalEntry();
    }

    return () => {
      cancelled = true;
      window.removeEventListener('popstate', handlePopState);
      if (hasPushed && !closedByPopstate) {
        const activeStack = readModalStack(window.history.state);
        if (activeStack[activeStack.length - 1] === token) {
          triggerHistoryBack();
        }
      }
    };
  }, [isOpen]);
}
