import { useEffect } from 'react';

interface SavedScrollStyles {
  scrollY: number;
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  htmlScrollBehavior: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
  bodyPaddingRight: string;
}

let activeLockCount = 0;
let savedStyles: SavedScrollStyles | null = null;

function lockBodyScroll(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  activeLockCount += 1;
  if (activeLockCount > 1) return;

  const html = document.documentElement;
  const body = document.body;
  const scrollY = window.scrollY || html.scrollTop || 0;
  const scrollbarWidth = window.innerWidth - html.clientWidth;

  savedStyles = {
    scrollY,
    htmlOverflow: html.style.overflow,
    htmlOverscrollBehavior: html.style.overscrollBehavior,
    htmlScrollBehavior: html.style.scrollBehavior,
    bodyOverflow: body.style.overflow,
    bodyOverscrollBehavior: body.style.overscrollBehavior,
    bodyPosition: body.style.position,
    bodyTop: body.style.top,
    bodyLeft: body.style.left,
    bodyRight: body.style.right,
    bodyWidth: body.style.width,
    bodyPaddingRight: body.style.paddingRight,
  };

  html.style.overflow = 'hidden';
  html.style.overscrollBehavior = 'none';

  body.style.overflow = 'hidden';
  body.style.overscrollBehavior = 'none';
  body.style.position = 'fixed';
  body.style.top = `-${scrollY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';

  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${scrollbarWidth}px`;
  }
}

function unlockBodyScroll(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (activeLockCount === 0) return;

  activeLockCount -= 1;
  if (activeLockCount > 0 || !savedStyles) return;

  const html = document.documentElement;
  const body = document.body;
  const snapshot = savedStyles;
  savedStyles = null;

  html.style.overflow = snapshot.htmlOverflow;
  html.style.overscrollBehavior = snapshot.htmlOverscrollBehavior;

  body.style.overflow = snapshot.bodyOverflow;
  body.style.overscrollBehavior = snapshot.bodyOverscrollBehavior;
  body.style.position = snapshot.bodyPosition;
  body.style.top = snapshot.bodyTop;
  body.style.left = snapshot.bodyLeft;
  body.style.right = snapshot.bodyRight;
  body.style.width = snapshot.bodyWidth;
  body.style.paddingRight = snapshot.bodyPaddingRight;

  html.style.scrollBehavior = 'auto';
  window.scrollTo(0, snapshot.scrollY);
  html.style.scrollBehavior = snapshot.htmlScrollBehavior;
}

/**
 * Locks background page scrolling (including iOS Safari touch scrolling and overscroll chaining)
 * while a modal dialog is open, restoring exact scroll position on close.
 */
export function useBodyScrollLock(isLocked: boolean): void {
  useEffect(() => {
    if (!isLocked) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [isLocked]);
}
