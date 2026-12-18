import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { CURRENT_RELEASE_ID } from '../features/release/ReleaseAnnouncementOverlay';

const UPDATE_NOTICE_STORAGE_KEY = 'ww_update_notice_eldoria_infinite_wall_v1';

function getStorageKey(userId: number): string {
  return `${UPDATE_NOTICE_STORAGE_KEY}_${userId}`;
}

function hasSeenUpdateNotice(userId: number): boolean {
  try {
    return window.localStorage.getItem(getStorageKey(userId)) === '1';
  } catch {
    return false;
  }
}

function markUpdateNoticeSeen(userId: number): void {
  try {
    window.localStorage.setItem(getStorageKey(userId), '1');
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function UpdateNoticeBanner() {
  const { user, isLoading } = useAuth();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isLoading || !user || user.terms_accepted === false) {
      setVisible(false);
      return;
    }
    // Wait until the major release overlay (if active) is already dismissed
    if (user.last_seen_release_id !== CURRENT_RELEASE_ID) {
      setVisible(false);
      return;
    }
    setVisible(!hasSeenUpdateNotice(user.id));
  }, [user, isLoading]);

  const handleDismiss = () => {
    if (user) {
      markUpdateNoticeSeen(user.id);
    }
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="region"
          aria-label="Уведомление об обновлении"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4"
        >
          <div className="rounded-xl border border-[#D4A853]/45 bg-[#141419]/92 backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.45)] px-4 py-3 flex items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/12 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <Sparkles className="w-4 h-4 text-[#D4A853]" />
              </div>
              <div className="text-xs sm:text-sm leading-snug text-[#E6E1D6] space-y-0.5 min-w-0">
                <p className="font-semibold text-[#F5F3EE]">Обновление на сайте</p>
                <p className="text-[#C7C2B8]">
                  В Элдории улучшены бои, диалоги и переходы между локациями. В берлоге добавлена
                  бесконечная стена.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDismiss}
                className="px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E2BC6C] transition-colors whitespace-nowrap cursor-pointer"
              >
                Понятно
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Закрыть уведомление об обновлении"
                className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
