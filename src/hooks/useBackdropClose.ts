import { useCallback, useRef, type MouseEvent, type PointerEvent } from 'react';

/**
 * Closes a modal only when both pointerdown AND click happen directly on the backdrop element.
 * Prevents accidental dismissal on desktop when selecting text inside an input/textarea
 * and releasing the mouse button outside the modal over the backdrop.
 */
export function useBackdropClose(onClose: () => void, disabled = false) {
  const pointerDownOnBackdropRef = useRef(false);

  const onPointerDownCapture = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      pointerDownOnBackdropRef.current =
        !disabled &&
        e.target === e.currentTarget &&
        (e.pointerType !== 'mouse' || e.button === 0);
    },
    [disabled]
  );

  const onClick = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      const startedOnBackdrop = pointerDownOnBackdropRef.current;
      pointerDownOnBackdropRef.current = false;
      if (!disabled && startedOnBackdrop && e.target === e.currentTarget) {
        onClose();
      }
    },
    [disabled, onClose]
  );

  return { onPointerDownCapture, onClick };
}
