import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../hooks/useAuth';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

export const CURRENT_RELEASE_ID = 'eldoria-personal-chronicles-2026-01';

const BACKDROP_URL = '/assets/locations/ashen_citadel_peak.jpg';
const REQUIRED_DODGES = 3;

interface ButtonPosition {
  left: number;
  top: number;
}

function getLocalSeenKey(userId: number): string {
  return `ww_seen_release_v1_${userId}`;
}

function hasLocalSeenRelease(userId: number): boolean {
  try {
    return window.localStorage.getItem(getLocalSeenKey(userId)) === CURRENT_RELEASE_ID;
  } catch {
    return false;
  }
}

function markLocalSeenRelease(userId: number): void {
  try {
    window.localStorage.setItem(getLocalSeenKey(userId), CURRENT_RELEASE_ID);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function pickNextButtonPosition(
  btnWidth: number,
  btnHeight: number,
  prevCenter: { x: number; y: number }
): ButtonPosition {
  const padding = 24;
  const maxLeft = Math.max(padding, window.innerWidth - btnWidth - padding);
  const maxTop = Math.max(padding, window.innerHeight - btnHeight - padding);

  const minDistance = Math.min(260, Math.max(120, Math.min(window.innerWidth, window.innerHeight) * 0.35));

  let bestCandidate: ButtonPosition = { left: padding, top: padding };
  let bestDistance = -1;

  for (let attempt = 0; attempt < 24; attempt++) {
    const left = padding + Math.random() * Math.max(0, maxLeft - padding);
    const top = padding + Math.random() * Math.max(0, maxTop - padding);
    const centerX = left + btnWidth / 2;
    const centerY = top + btnHeight / 2;
    const distance = Math.hypot(centerX - prevCenter.x, centerY - prevCenter.y);

    if (distance > bestDistance) {
      bestDistance = distance;
      bestCandidate = { left, top };
    }
    if (distance >= minDistance) {
      return { left, top };
    }
  }

  return bestCandidate;
}

export function ReleaseAnnouncementOverlay() {
  const { user, isLoading, acknowledgeRelease } = useAuth();

  const [dismissedForUserId, setDismissedForUserId] = useState<number | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [dodgeCount, setDodgeCount] = useState(0);
  const [buttonPosition, setButtonPosition] = useState<ButtonPosition | null>(null);

  const isOpen = Boolean(
    !isLoading &&
      user &&
      user.terms_accepted !== false &&
      user.last_seen_release_id !== CURRENT_RELEASE_ID &&
      dismissedForUserId !== user.id &&
      !hasLocalSeenRelease(user.id)
  );

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    setDodgeCount(0);
    setButtonPosition(null);
  }, [isOpen, user?.id]);

  // Keep relocated button inside viewport if window resizes
  useEffect(() => {
    if (!isOpen || !buttonPosition) return;
    const handleResize = () => {
      setButtonPosition((prev) => {
        if (!prev) return prev;
        const padding = 24;
        const maxLeft = Math.max(padding, window.innerWidth - 220 - padding);
        const maxTop = Math.max(padding, window.innerHeight - 56 - padding);
        return {
          left: Math.min(Math.max(padding, prev.left), maxLeft),
          top: Math.min(Math.max(padding, prev.top), maxTop),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen, buttonPosition]);

  const handleDismiss = useCallback(() => {
    if (!user) return;
    markLocalSeenRelease(user.id);
    setDismissedForUserId(user.id);
    void acknowledgeRelease(CURRENT_RELEASE_ID);
  }, [user, acknowledgeRelease]);

  const handleContinueClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      if (dodgeCount < REQUIRED_DODGES) {
        const rect = event.currentTarget.getBoundingClientRect();
        const nextPos = pickNextButtonPosition(rect.width || 190, rect.height || 48, {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        });
        setDodgeCount((prev) => prev + 1);
        setButtonPosition(nextPos);
        return;
      }

      handleDismiss();
    },
    [dodgeCount, handleDismiss]
  );

  return (
    <AnimatePresence>
      {isOpen && user && (
        <motion.div
          key="release-announcement-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[65] flex flex-col justify-between overflow-y-auto overscroll-contain bg-[#0B0B0E]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="release-announcement-title"
          aria-describedby="release-announcement-speech"
        >
          {/* Full-bleed atmospheric backdrop with guaranteed dark fallback */}
          <div className="pointer-events-none fixed inset-0 overflow-hidden bg-gradient-to-b from-[#160A07] via-[#0E0B0E] to-[#0B0B0E]">
            {!imageFailed && (
              <motion.img
                src={BACKDROP_URL}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                initial={{ scale: 1.06, opacity: 0 }}
                animate={{ scale: 1.01, opacity: 0.42 }}
                transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                className="h-full w-full object-cover object-center select-none"
              />
            )}

            {/* Measured multi-layer scrims ensuring high contrast across the entire viewport */}
            <div className="absolute inset-0 bg-gradient-to-b from-[#0B0B0E]/90 via-[#0B0B0E]/68 to-[#0B0B0E]/96" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(212,168,83,0.12)_0%,rgba(11,11,14,0.45)_54%,rgba(11,11,14,0.94)_100%)]" />
            <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[#0B0B0E] via-[#0B0B0E]/80 to-transparent" />
          </div>

          {/* Centered editorial proclamation */}
          <div className="relative z-10 flex-1 flex items-center justify-center px-6 sm:px-10 py-10">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.36, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-3xl text-center space-y-7 sm:space-y-8"
            >
              {/* Delicate gilded hairline ornament */}
              <div className="flex items-center justify-center gap-4" aria-hidden="true">
                <span className="h-px w-14 sm:w-24 bg-gradient-to-r from-transparent to-[#D4A853]/70" />
                <span className="h-2 w-2 rotate-45 border border-[#D4A853]/85 bg-[#D4A853]/25" />
                <span className="h-px w-14 sm:w-24 bg-gradient-to-l from-transparent to-[#D4A853]/70" />
              </div>

              <div className="space-y-4">
                <p className="text-sm sm:text-base font-medium text-[#D4A853] tracking-wide">
                  {user.username}, врата новой эпохи распахнуты
                </p>

                <h1
                  id="release-announcement-title"
                  className="font-display text-3xl sm:text-5xl md:text-6xl font-semibold tracking-tight text-[#F5F3EE] leading-[1.12] max-w-2xl mx-auto"
                >
                  В Элдории у каждого героя своя легенда
                </h1>
              </div>

              <div
                id="release-announcement-speech"
                className="space-y-3.5 text-base sm:text-lg md:text-[1.22rem] text-[#E6E1D6]/92 leading-relaxed max-w-2xl mx-auto font-normal"
              >
                <p>
                  Отныне этот мир хранит именно твой путь — каждую клятву, каждый шаг сквозь
                  испытания и личную сагу, которую не дано повторить никому другому.
                </p>
                <p className="text-[#CFC9BC]">
                  Вход в Элдорию ждёт тебя прямо в твоей Берлоге — шагни в пламя очага, и за свои
                  подвиги в игре ты получишь уникальные награды.
                </p>
              </div>

              <div className="flex items-center justify-center pt-2 min-h-[56px]">
                {buttonPosition === null && (
                  <button
                    type="button"
                    onClick={handleContinueClick}
                    className="inline-flex items-center justify-center min-h-[48px] px-7 py-3 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm sm:text-base font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_10px_32px_rgba(212,168,83,0.28)]"
                  >
                    <span>Ухты как круто</span>
                  </button>
                )}
              </div>
            </motion.div>
          </div>

          {/* Relocated runaway button after clicks 1..3 */}
          {buttonPosition !== null && (
            <motion.button
              key={`release-dodge-btn-${dodgeCount}`}
              type="button"
              onClick={handleContinueClick}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              style={{
                left: `${buttonPosition.left}px`,
                top: `${buttonPosition.top}px`,
              }}
              className="fixed z-30 inline-flex items-center justify-center min-h-[48px] px-7 py-3 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm sm:text-base font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_10px_32px_rgba(212,168,83,0.34)]"
            >
              <span>Ухты как круто</span>
            </motion.button>
          )}

          {/* Quiet bottom hairline balance */}
          <div className="relative z-10 pb-6 sm:pb-8 flex justify-center">
            <span
              aria-hidden="true"
              className="h-px w-32 bg-gradient-to-r from-transparent via-white/15 to-transparent"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
