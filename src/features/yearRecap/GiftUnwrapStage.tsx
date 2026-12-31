import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Crown, Eye, Maximize2, Pause, Play, RotateCcw, Sparkles, X } from 'lucide-react';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import type { YearRecapCategory, YearRecapEntryDTO, YearRecapRank } from '../../types';
import { YEAR_RECAP_CATEGORY_LABELS } from '../../types';
import { RecapPosterCard, getCategoryIcon, getRankLabel } from './RecapPosterCard';

interface Props {
  year: number;
  memberId: number;
  memberUsername: string;
  category: YearRecapCategory;
  entries: YearRecapEntryDTO[];
  festiveMotionEnabled: boolean;
  isPreviewMode?: boolean;
  serverViewedRanks?: YearRecapRank[];
  onEntriesViewed?: (ranks: YearRecapRank[]) => Promise<void> | void;
  onBurst: (clientX: number, clientY: number, intensity?: 'soft' | 'grand') => void;
  onGrandFinale: () => void;
}

interface BoxTheme {
  imageUrl: string;
  frameBg: string;
  auraColor: string;
  accentColor: string;
  borderColor: string;
  glowShadow: string;
  spotlightGlow: string;
  tagline: string;
}

const BOX_THEMES: Record<YearRecapRank, BoxTheme> = {
  5: {
    imageUrl: '/assets/year_recap/gift_eldoria_rank_5.webp',
    frameBg: 'radial-gradient(ellipse at 50% 38%, #183A2E 0%, #0E1F19 56%, #0A0D0E 100%)',
    auraColor: 'rgba(212, 168, 83, 0.28)',
    accentColor: '#D4A853',
    borderColor: 'border-[#D4A853]/35 hover:border-[#E5BC6B]/60',
    glowShadow: 'hover:shadow-[0_18px_42px_-12px_rgba(212,168,83,0.34)]',
    spotlightGlow: 'rgba(212, 168, 83, 0.28)',
    tagline: 'Открываем с 5-го места',
  },
  4: {
    imageUrl: '/assets/year_recap/gift_eldoria_rank_4.webp',
    frameBg: 'radial-gradient(ellipse at 50% 38%, #182C4F 0%, #0E182D 56%, #0A0D14 100%)',
    auraColor: 'rgba(125, 211, 252, 0.28)',
    accentColor: '#93C5FD',
    borderColor: 'border-[#93C5FD]/35 hover:border-[#BAE6FD]/60',
    glowShadow: 'hover:shadow-[0_18px_42px_-12px_rgba(147,197,253,0.34)]',
    spotlightGlow: 'rgba(147, 197, 253, 0.26)',
    tagline: 'Четвёртый подарок',
  },
  3: {
    imageUrl: '/assets/year_recap/gift_eldoria_rank_3.webp',
    frameBg: 'radial-gradient(ellipse at 50% 38%, #3A1D42 0%, #201025 56%, #0D0A10 100%)',
    auraColor: 'rgba(232, 168, 124, 0.30)',
    accentColor: '#E8A87C',
    borderColor: 'border-[#E8A87C]/40 hover:border-[#F5C7A4]/65',
    glowShadow: 'hover:shadow-[0_18px_42px_-12px_rgba(232,168,124,0.36)]',
    spotlightGlow: 'rgba(232, 168, 124, 0.28)',
    tagline: 'Бронза года',
  },
  2: {
    imageUrl: '/assets/year_recap/gift_eldoria_rank_2.webp',
    frameBg: 'radial-gradient(ellipse at 50% 38%, #2E2416 0%, #19140E 56%, #0C0B0C 100%)',
    auraColor: 'rgba(245, 210, 123, 0.34)',
    accentColor: '#F5D27B',
    borderColor: 'border-[#F5D27B]/45 hover:border-[#FDE6A8]/70',
    glowShadow: 'hover:shadow-[0_20px_46px_-12px_rgba(245,210,123,0.42)]',
    spotlightGlow: 'rgba(245, 210, 123, 0.34)',
    tagline: 'В шаге от вершины',
  },
  1: {
    imageUrl: '/assets/year_recap/gift_eldoria_rank_1.webp',
    frameBg: 'radial-gradient(ellipse at 36% 48%, #5D1223 0%, #2D0A13 52%, #11090D 100%)',
    auraColor: 'rgba(245, 210, 123, 0.44)',
    accentColor: '#F5D27B',
    borderColor: 'border-[#F5D27B]/60 hover:border-[#FFF1B8]/85',
    glowShadow: 'hover:shadow-[0_26px_64px_-14px_rgba(245,210,123,0.5)]',
    spotlightGlow: 'rgba(245, 210, 123, 0.44)',
    tagline: 'Главный подарок года',
  },
};

const REVEAL_ORDER: YearRecapRank[] = [5, 4, 3, 2, 1];

const RISE_DURATION_MS = 540;
const COLLAPSE_DURATION_MS = 480;
const AUTO_HOLD_MS = 2600;
const AUTO_HOLD_HERO_MS = 3500;

interface RectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

type SpotlightPhase = 'rising' | 'revealed' | 'collapsing';

interface SpotlightState {
  entry: YearRecapEntryDTO;
  phase: SpotlightPhase;
  mode: 'unwrap' | 'inspect';
  originRect: RectSnapshot;
  targetOffset: { x: number; y: number; scaleX: number; scaleY: number };
}

function getFallbackRect(): RectSnapshot {
  const w = Math.min(window.innerWidth * 0.6, 260);
  const h = 300;
  return {
    left: (window.innerWidth - w) / 2,
    top: (window.innerHeight - h) / 2,
    width: w,
    height: h,
  };
}

function computeCenterDelta(rect: RectSnapshot, refW: number, refH: number) {
  const vpCx = window.innerWidth / 2;
  const vpCy = window.innerHeight / 2;
  const rectCx = rect.left + rect.width / 2;
  const rectCy = rect.top + rect.height / 2;
  const rawScaleX = rect.width / Math.max(refW, 1);
  const rawScaleY = rect.height / Math.max(refH, 1);
  return {
    x: rectCx - vpCx,
    y: rectCy - vpCy,
    scaleX: Math.min(Math.max(rawScaleX, 0.18), 1.05),
    scaleY: Math.min(Math.max(rawScaleY, 0.18), 1.05),
  };
}

interface GiftBoxFaceProps {
  entry: YearRecapEntryDTO;
  theme: BoxTheme;
  isHeroRank: boolean;
  isOpening?: boolean;
  compact?: boolean;
}

function GiftBoxFace({ entry, theme, isHeroRank, isOpening = false }: GiftBoxFaceProps) {
  return (
    <div
      className={`relative w-full h-full min-h-[inherit] overflow-hidden rounded-2xl border transition-colors duration-300 ${theme.borderColor}`}
      style={{ background: theme.frameBg }}
    >
      {/* Subtle gilded inner frame hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[6px] rounded-[12px] border border-white/[0.06]"
      />

      {/* Ambient Eldoria candlelight aura behind the gift model */}
      <motion.div
        aria-hidden="true"
        animate={
          isOpening
            ? {
                scale: [1, 1.35, 1.7],
                opacity: [0.7, 1, 1],
                transition: { duration: 0.48, ease: 'easeOut' },
              }
            : { scale: 1, opacity: 0.72 }
        }
        className={`pointer-events-none absolute rounded-full blur-3xl transition-opacity duration-300 group-hover:opacity-100 ${
          isHeroRank
            ? 'left-1/2 sm:left-[34%] top-[44%] sm:top-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-56'
            : 'left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-48 h-48'
        }`}
        style={{
          background: `radial-gradient(circle, ${theme.auraColor} 0%, transparent 72%)`,
        }}
      />

      {/* Radiant burst flash right before full-screen reveal */}
      {isOpening && (
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.22, 0.78] }}
          transition={{ duration: 0.48, ease: 'easeIn' }}
          className="pointer-events-none absolute inset-0 z-20"
          style={{
            background: `radial-gradient(circle at center, #FFF5D2 0%, ${theme.auraColor} 48%, transparent 80%)`,
          }}
        />
      )}

      {isHeroRank ? (
        <div className="relative z-10 h-full min-h-[inherit] flex flex-col justify-between p-5 sm:p-6">
          <div className="w-full flex items-center justify-between gap-2">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#FFF1B8] bg-black/45 backdrop-blur-sm px-2.5 py-1 rounded-md border border-[#F5D27B]/35">
              № {entry.rank}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[#FFF1B8] bg-black/45 backdrop-blur-sm px-2.5 py-1 rounded-md border border-[#F5D27B]/40">
              <Crown className="w-3.5 h-3.5 text-[#F5D27B]" />
              Финал
            </span>
          </div>

          <div className="my-auto py-2 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-10">
            {/* Hero Eldoria Imperial Gift Chest */}
            <motion.div
              animate={
                isOpening
                  ? {
                      scale: [1, 1.07, 1.18],
                      y: [0, -8, -14],
                      rotate: [0, -2.5, 2.5, -1.5, 0],
                      transition: { duration: 0.46, ease: 'easeOut' },
                    }
                  : { scale: 1, y: 0, rotate: 0 }
              }
              className="relative flex items-center justify-center shrink-0"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-[78%] h-7 rounded-full bg-black/75 blur-md"
              />
              <img
                src={theme.imageUrl}
                alt={`Подарок № ${entry.rank}`}
                referrerPolicy="no-referrer"
                draggable={false}
                className="relative w-56 h-42 sm:w-68 sm:h-52 object-contain select-none drop-shadow-[0_18px_28px_rgba(0,0,0,0.85)] transition-transform duration-300 ease-out group-hover:-translate-y-1.5 group-hover:scale-[1.05]"
              />
            </motion.div>

            {/* Hero caption & CTA */}
            <div className="flex flex-col items-center sm:items-start text-center sm:text-left max-w-xs space-y-2.5">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[#F5D27B]">
                <Sparkles className="w-3.5 h-3.5" />
                Реликвия года
              </span>
              <p className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight">
                {theme.tagline}
              </p>
              <p className="text-xs sm:text-sm text-[#D6D2C9]/85 leading-relaxed">
                Самый ценный выбор этого года запечатан внутри.
              </p>
              <span
                className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#F5D27B]/45 bg-black/45 backdrop-blur-md text-xs uppercase tracking-[0.16em] font-semibold transition-colors group-hover:bg-[#F5D27B]/15"
                style={{ color: theme.accentColor }}
              >
                Нажмите, чтобы распаковать
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative z-10 h-full min-h-[inherit] flex flex-col items-center justify-between p-4 sm:p-5">
          <div className="w-full flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#F5F3EE]/90 bg-black/45 backdrop-blur-sm px-2.5 py-1 rounded-md border border-white/15">
              № {entry.rank}
            </span>
          </div>

          {/* Transparent Eldoria Gift Box Model */}
          <motion.div
            animate={
              isOpening
                ? {
                    scale: [1, 1.08, 1.2],
                    y: [0, -8, -14],
                    rotate: [0, -3.5, 3.5, -2, 0],
                    transition: { duration: 0.46, ease: 'easeOut' },
                  }
                : { scale: 1, y: 0, rotate: 0 }
            }
            className="relative my-auto py-2 flex items-center justify-center"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[74%] h-5 rounded-full bg-black/75 blur-md"
            />
            <img
              src={theme.imageUrl}
              alt={`Подарок № ${entry.rank}`}
              referrerPolicy="no-referrer"
              draggable={false}
              className="relative w-40 h-40 sm:w-44 sm:h-44 object-contain select-none drop-shadow-[0_16px_22px_rgba(0,0,0,0.85)] transition-transform duration-300 ease-out group-hover:-translate-y-1.5 group-hover:scale-[1.06]"
            />
          </motion.div>

          {/* Bottom prompt */}
          <div className="w-full text-center bg-black/45 backdrop-blur-md rounded-xl border border-white/10 px-3 py-2.5">
            <p className="font-display text-sm sm:text-base text-[#F5F3EE] leading-tight">
              {theme.tagline}
            </p>
            <p
              className="mt-1 text-[11px] uppercase tracking-[0.16em] transition-opacity opacity-90 group-hover:opacity-100"
              style={{ color: theme.accentColor }}
            >
              Нажмите, чтобы распаковать
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

interface SpotlightOverlayProps {
  spotlight: SpotlightState;
  memberUsername: string;
  category: YearRecapCategory;
  year: number;
  festiveMotionEnabled: boolean;
  isAutoPlaying: boolean;
  onClose: () => void;
}

function GiftSpotlightOverlay({
  spotlight,
  memberUsername,
  category,
  year,
  festiveMotionEnabled,
  isAutoPlaying,
  onClose,
}: SpotlightOverlayProps) {
  const { entry, phase, mode, originRect, targetOffset } = spotlight;
  const theme = BOX_THEMES[entry.rank];
  const isHeroRank = entry.rank === 1;
  const cardRef = useRef<HTMLDivElement | null>(null);

  const riseOffset = useMemo(() => {
    const startW = isHeroRank ? Math.min(window.innerWidth - 32, 680) : Math.min(window.innerWidth - 40, 310);
    const startH = isHeroRank ? 320 : 370;
    const base = computeCenterDelta(originRect, startW, startH);
    return {
      ...base,
      boxW: startW,
      boxH: startH,
    };
  }, [originRect, isHeroRank]);

  const cardWidthClass = isHeroRank ? 'max-w-4xl' : 'max-w-3xl';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Подарок № ${entry.rank}: ${entry.title_name}`}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 md:p-8"
      onClick={(e) => {
        if (e.target === e.currentTarget && phase === 'revealed') {
          onClose();
        }
      }}
    >
      {/* Dimmed theatrical backdrop */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: phase === 'collapsing' ? 0 : 1 }}
        transition={{
          duration: festiveMotionEnabled ? (phase === 'collapsing' ? 0.36 : 0.32) : 0.12,
          ease: 'easeOut',
        }}
        onClick={() => {
          if (phase === 'revealed') onClose();
        }}
        className="absolute inset-0 bg-[#07070B]/84 backdrop-blur-md"
      />

      {/* Ambient radial spotlight halo behind the opened card */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{
          opacity: phase === 'revealed' ? 1 : phase === 'rising' ? 0.35 : 0,
          scale: phase === 'revealed' ? 1 : 0.72,
        }}
        transition={{ duration: festiveMotionEnabled ? 0.45 : 0.15, ease: 'easeOut' }}
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div
          className="w-[min(92vw,760px)] h-[min(78vh,620px)] rounded-full blur-3xl"
          style={{
            background: `radial-gradient(circle, ${theme.spotlightGlow} 0%, transparent 70%)`,
          }}
        />
      </motion.div>

      {/* PHASE 1: Gift box arcs UP from its slot into the center of the screen & bursts open */}
      {phase === 'rising' && mode === 'unwrap' && (
        <motion.div
          key={`spotlight-rise-${entry.rank}`}
          aria-hidden="true"
          initial={{
            x: riseOffset.x,
            y: riseOffset.y,
            scaleX: riseOffset.scaleX,
            scaleY: riseOffset.scaleY,
            rotate: 0,
            opacity: 1,
          }}
          animate={
            festiveMotionEnabled
              ? {
                  x: [riseOffset.x, riseOffset.x * 0.25, 0],
                  y: [riseOffset.y, Math.min(riseOffset.y, 0) - 72, 0],
                  scaleX: [riseOffset.scaleX, 0.96, 1.06],
                  scaleY: [riseOffset.scaleY, 0.96, 1.06],
                  rotate: [0, -4, 3, -1.5, 0],
                  opacity: [1, 1, 1],
                }
              : {
                  x: 0,
                  y: 0,
                  scaleX: 1,
                  scaleY: 1,
                  rotate: 0,
                  opacity: 1,
                }
          }
          transition={{
            duration: festiveMotionEnabled ? RISE_DURATION_MS / 1000 : 0.08,
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{
            width: riseOffset.boxW,
            height: riseOffset.boxH,
          }}
          className="relative z-10 pointer-events-none shadow-[0_32px_90px_-18px_rgba(0,0,0,0.92)] rounded-2xl"
        >
          <GiftBoxFace
            entry={entry}
            theme={theme}
            isHeroRank={isHeroRank}
            isOpening={festiveMotionEnabled}
          />
        </motion.div>
      )}

      {/* PHASE 2 & 3: Full-screen showcase card -> smoothly collapses back into its grid slot */}
      {(phase === 'revealed' || phase === 'collapsing') && (
        <motion.div
          ref={cardRef}
          key={`spotlight-card-${entry.rank}`}
          initial={
            festiveMotionEnabled
              ? mode === 'inspect'
                ? {
                    x: riseOffset.x,
                    y: riseOffset.y,
                    scale: 0.42,
                    opacity: 0.4,
                  }
                : {
                    scale: 0.72,
                    y: 28,
                    opacity: 0,
                  }
              : { opacity: 0 }
          }
          animate={
            phase === 'collapsing'
              ? festiveMotionEnabled
                ? {
                    x: targetOffset.x,
                    y: targetOffset.y,
                    scaleX: targetOffset.scaleX,
                    scaleY: targetOffset.scaleY,
                    opacity: 0.12,
                  }
                : { opacity: 0 }
              : {
                  x: 0,
                  y: 0,
                  scale: 1,
                  scaleX: 1,
                  scaleY: 1,
                  opacity: 1,
                }
          }
          transition={
            phase === 'collapsing'
              ? {
                  duration: festiveMotionEnabled ? COLLAPSE_DURATION_MS / 1000 : 0.12,
                  ease: [0.55, 0.06, 0.68, 0.19],
                }
              : {
                  duration: festiveMotionEnabled ? 0.46 : 0.14,
                  ease: [0.16, 1, 0.3, 1],
                }
          }
          className={`relative z-10 w-full ${cardWidthClass} max-h-[90vh] overflow-y-auto rounded-3xl border ${
            isHeroRank ? 'border-[#F5D27B]/65' : 'border-[#D4A853]/40'
          } bg-gradient-to-b from-[#1B171D]/98 via-[#14141A]/98 to-[#0F0F14]/98 shadow-[0_38px_120px_-24px_rgba(0,0,0,0.95)]`}
        >
          {/* Decorative top sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-44"
            style={{
              background: `radial-gradient(ellipse at top center, ${theme.spotlightGlow} 0%, transparent 72%)`,
            }}
          />

          {/* Close button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Свернуть карточку обратно"
            className="absolute top-4 right-4 z-20 p-2 rounded-full border border-white/15 bg-black/45 hover:bg-black/70 text-[#D6D2C9] hover:text-[#F5F3EE] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="relative p-6 sm:p-8 md:p-10 flex flex-col md:flex-row gap-6 sm:gap-8 md:gap-10 items-center md:items-start">
            {/* Large hero poster */}
            <motion.div
              initial={festiveMotionEnabled ? { scale: 0.9, y: 12 } : false}
              animate={{ scale: 1, y: 0 }}
              transition={{ duration: 0.45, delay: festiveMotionEnabled ? 0.06 : 0, ease: [0.16, 1, 0.3, 1] }}
              className="w-48 sm:w-56 md:w-64 shrink-0"
            >
              <RecapPosterCard
                title={entry.title_name}
                category={entry.category}
                coverUrl={entry.cover_url}
                releaseYear={entry.release_year}
                className={`shadow-[0_24px_64px_-16px_rgba(0,0,0,0.9)] ${
                  isHeroRank ? 'border-[#F5D27B]/55' : 'border-[#D4A853]/35'
                }`}
              />
            </motion.div>

            {/* Full title + full unabbreviated member note */}
            <div className="min-w-0 flex-1 w-full flex flex-col gap-5 text-center md:text-left">
              <div className="space-y-2.5 pr-0 md:pr-10">
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 text-xs uppercase tracking-[0.2em] text-[#D4A853]">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono font-semibold ${
                      isHeroRank
                        ? 'border-[#F5D27B]/55 bg-[#D4A853]/18 text-[#FFF1B8]'
                        : 'border-[#D4A853]/35 bg-[#D4A853]/10 text-[#F5D27B]'
                    }`}
                  >
                    {isHeroRank && <Crown className="w-3.5 h-3.5" />}
                    {getRankLabel(entry.rank)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#C9C4BA]">
                    {getCategoryIcon(category, 'w-3.5 h-3.5 text-[#D4A853]')}
                    <span>{YEAR_RECAP_CATEGORY_LABELS[category]}</span>
                  </span>
                  {entry.release_year && (
                    <>
                      <span className="text-white/25">·</span>
                      <span className="font-mono text-[#9A968E] tabular-nums">
                        {entry.release_year}
                      </span>
                    </>
                  )}
                </div>

                <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#9A968E]">
                  Подарок от <span className="text-[#F5F3EE] font-semibold">{memberUsername}</span> ·{' '}
                  {year}
                </p>

                <h3 className="font-display text-3xl sm:text-4xl font-semibold text-[#F5F3EE] leading-[1.12] tracking-tight">
                  {entry.title_name}
                </h3>
              </div>

              {/* Member note / quote */}
              <div className="w-full rounded-2xl border border-[#D4A853]/25 bg-black/30 px-5 py-4 sm:px-6 sm:py-5">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#D4A853] font-mono mb-2">
                  Заметка от {memberUsername}
                </p>
                {entry.note ? (
                  <blockquote className="font-display italic text-lg sm:text-xl text-[#F2EFE8] leading-relaxed whitespace-pre-wrap break-words">
                    «{entry.note}»
                  </blockquote>
                ) : (
                  <p className="text-sm sm:text-base text-[#9A968E] italic">
                    Без дополнительной заметки — выбор говорит сам за себя.
                  </p>
                )}
              </div>

              {/* Dismiss / return-to-slot action */}
              <div className="pt-1 flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="text-xs text-[#9A968E]">
                  {isAutoPlaying
                    ? 'Авто-распаковка: скоро свернётся на своё место...'
                    : 'Нажмите на кнопку, мимо карточки или Esc, чтобы свернуть'}
                </span>

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4A853] to-[#EBC773] hover:from-[#E5BC6B] hover:to-[#F7DA8C] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isAutoPlaying ? 'Свернуть сейчас' : 'Готово'}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>,
    document.body
  );
}

interface GiftBoxCardProps {
  entry: YearRecapEntryDTO;
  isOpened: boolean;
  isSpotlighted: boolean;
  justLanded: boolean;
  festiveMotionEnabled: boolean;
  isHeroRank: boolean;
  boxRef: (el: HTMLDivElement | null) => void;
  onClickUnwrap: (rank: YearRecapRank) => void;
  onClickInspect: (rank: YearRecapRank) => void;
}

function GiftBoxCard({
  entry,
  isOpened,
  isSpotlighted,
  justLanded,
  festiveMotionEnabled,
  isHeroRank,
  boxRef,
  onClickUnwrap,
  onClickInspect,
}: GiftBoxCardProps) {
  const theme = BOX_THEMES[entry.rank];

  return (
    <div
      ref={boxRef}
      className={`relative ${isHeroRank ? 'col-span-full' : ''}`}
    >
      {isSpotlighted ? (
        <motion.div
          key={`pedestal-${entry.rank}`}
          initial={{ opacity: 0.45 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          className={`w-full rounded-2xl border border-dashed border-[#D4A853]/45 bg-[#D4A853]/[0.04] flex flex-col items-center justify-center gap-2 text-center p-5 ${
            isHeroRank ? 'min-h-[260px] sm:min-h-[290px]' : 'min-h-[300px] sm:min-h-[330px]'
          }`}
        >
          <Sparkles className="w-5 h-5 text-[#D4A853]/75 animate-pulse" />
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#D4A853]/80">
            Подарок № {entry.rank}
          </span>
          <span className="text-xs text-[#9A968E]">Открыт в центре экрана</span>
        </motion.div>
      ) : !isOpened ? (
        <motion.button
          key={`wrapped-${entry.rank}`}
          type="button"
          onClick={() => onClickUnwrap(entry.rank)}
          initial={festiveMotionEnabled ? { opacity: 0, scale: 0.94 } : false}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          whileHover={festiveMotionEnabled ? { y: -4, scale: 1.015 } : undefined}
          whileTap={festiveMotionEnabled ? { scale: 0.985 } : undefined}
          className={`group relative w-full text-left rounded-2xl ${theme.glowShadow} transition-shadow duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
            isHeroRank ? 'min-h-[260px] sm:min-h-[290px]' : 'min-h-[300px] sm:min-h-[330px]'
          }`}
        >
          <GiftBoxFace entry={entry} theme={theme} isHeroRank={isHeroRank} />
        </motion.button>
      ) : (
        <motion.article
          key={`opened-${entry.rank}`}
            onClick={() => onClickInspect(entry.rank)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClickInspect(entry.rank);
              }
            }}
            title="Нажмите, чтобы развернуть карточку"
            initial={
              festiveMotionEnabled && justLanded
                ? { opacity: 0.25, scale: 1.06 }
                : festiveMotionEnabled
                  ? { opacity: 0, scale: 0.92, y: 12 }
                  : { opacity: 1 }
            }
            animate={
              justLanded && festiveMotionEnabled
                ? {
                    opacity: 1,
                    scale: [1.05, 0.985, 1],
                    transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1] },
                  }
                : { opacity: 1, scale: 1, y: 0 }
            }
            className={`group relative overflow-hidden rounded-2xl border bg-[#141419]/95 backdrop-blur-md cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
              justLanded
                ? 'border-[#F5D27B]/75 shadow-[0_0_38px_-6px_rgba(245,210,123,0.5)]'
                : isHeroRank
                  ? 'border-[#D4A853]/55 hover:border-[#F5D27B]/75 shadow-[0_24px_64px_-20px_rgba(212,168,83,0.34)]'
                  : 'border-white/12 hover:border-[#D4A853]/45 shadow-[0_14px_34px_-18px_rgba(0,0,0,0.8)]'
            }`}
          >
            {/* Subtle top gold foil gleam on #1 */}
            {isHeroRank && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-32 opacity-30"
                style={{
                  background:
                    'radial-gradient(ellipse at top center, rgba(212,168,83,0.45) 0%, rgba(159,29,53,0.18) 45%, transparent 78%)',
                }}
              />
            )}

            {isHeroRank ? (
              <div className="relative p-5 sm:p-7 flex flex-col sm:flex-row gap-6 items-start">
                <div className="w-36 sm:w-44 shrink-0 mx-auto sm:mx-0">
                  <RecapPosterCard
                    title={entry.title_name}
                    category={entry.category}
                    coverUrl={entry.cover_url}
                    releaseYear={entry.release_year}
                    className="shadow-2xl border-[#D4A853]/40"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs uppercase tracking-[0.18em] text-[#D4A853]">
                      <Crown className="w-4 h-4 shrink-0" />
                      <span className="font-mono font-semibold">{getRankLabel(entry.rank)}</span>
                      {entry.release_year && (
                        <>
                          <span className="text-white/25">·</span>
                          <span className="font-mono text-[#9A968E] tabular-nums">
                            {entry.release_year}
                          </span>
                        </>
                      )}
                    </div>
                    <Maximize2 className="w-4 h-4 text-[#9A968E] opacity-0 group-hover:opacity-100 group-hover:text-[#F5D27B] transition-all shrink-0" />
                  </div>

                  <h4 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F3EE] leading-tight">
                    {entry.title_name}
                  </h4>

                  {entry.note ? (
                    <blockquote className="border-t border-b border-[#D4A853]/25 py-3.5 font-display italic text-base sm:text-lg text-[#ECE8DF] leading-relaxed">
                      «{entry.note}»
                    </blockquote>
                  ) : (
                    <p className="text-sm text-[#9A968E] italic">
                      Без дополнительной заметки — выбор говорит сам за себя.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 flex flex-col h-full">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#D4A853] tabular-nums">
                    № {entry.rank}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {entry.release_year && (
                      <span className="font-mono text-xs text-[#9A968E] tabular-nums">
                        {entry.release_year}
                      </span>
                    )}
                    <Maximize2 className="w-3.5 h-3.5 text-[#9A968E] opacity-0 group-hover:opacity-100 group-hover:text-[#F5D27B] transition-all" />
                  </div>
                </div>

                <RecapPosterCard
                  title={entry.title_name}
                  category={entry.category}
                  coverUrl={entry.cover_url}
                  releaseYear={entry.release_year}
                  className="w-full mb-3.5"
                />

                <h4 className="font-display text-lg font-semibold text-[#F5F3EE] leading-snug line-clamp-2">
                  {entry.title_name}
                </h4>

                {entry.note && (
                  <blockquote className="mt-3 pt-2.5 border-t border-white/10 font-display italic text-sm text-[#D6D2C9] leading-relaxed line-clamp-3">
                    «{entry.note}»
                  </blockquote>
                )}
              </div>
            )}
        </motion.article>
      )}
    </div>
  );
}

export function GiftUnwrapStage({
  year,
  memberId,
  memberUsername,
  category,
  entries,
  festiveMotionEnabled,
  isPreviewMode = false,
  serverViewedRanks,
  onEntriesViewed,
  onBurst,
  onGrandFinale,
}: Props) {
  const scopeKey = `${year}_${memberId}_${category}`;
  const reportedScopeKeyRef = useRef<string>(scopeKey);
  const reportedRanksRef = useRef<Set<number>>(new Set(serverViewedRanks ?? []));
  const onEntriesViewedRef = useRef(onEntriesViewed);
  onEntriesViewedRef.current = onEntriesViewed;

  // Reset reported tracker ONLY when switching year / member / category;
  // otherwise merge server-confirmed ranks without wiping in-flight reported ranks.
  if (reportedScopeKeyRef.current !== scopeKey) {
    reportedScopeKeyRef.current = scopeKey;
    reportedRanksRef.current = new Set(serverViewedRanks ?? []);
  } else if (serverViewedRanks) {
    for (const rank of serverViewedRanks) {
      reportedRanksRef.current.add(rank);
    }
  }

  const [localOpenedRanks, setLocalOpenedRanks] = useState<Set<number>>(() => new Set());
  const [spotlight, setSpotlight] = useState<SpotlightState | null>(null);
  const [justLandedRank, setJustLandedRank] = useState<number | null>(null);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);

  const boxRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const stageTimersRef = useRef<number[]>([]);
  const spotlightRef = useRef<SpotlightState | null>(null);
  spotlightRef.current = spotlight;

  useBodyScrollLock(Boolean(spotlight));

  const clearStageTimers = useCallback(() => {
    for (const id of stageTimersRef.current) {
      window.clearTimeout(id);
    }
    stageTimersRef.current = [];
  }, []);

  // Reset transient stage UI when switching year / member / category;
  // persistent opened state comes strictly from serverViewedRanks (never pre-opened before user unwraps)
  useEffect(() => {
    setIsAutoPlaying(false);
    setSpotlight(null);
    setJustLandedRank(null);
    clearStageTimers();
    setLocalOpenedRanks(new Set());
  }, [scopeKey, clearStageTimers]);

  useEffect(() => clearStageTimers, [clearStageTimers]);

  const openedRanks = useMemo(() => {
    const merged = new Set<number>(localOpenedRanks);
    if (!isPreviewMode && serverViewedRanks) {
      for (const rank of serverViewedRanks) {
        merged.add(rank);
      }
    }
    return merged;
  }, [localOpenedRanks, isPreviewMode, serverViewedRanks]);

  const orderedEntries = useMemo(() => {
    const byRank = new Map<number, YearRecapEntryDTO>();
    for (const item of entries) {
      if (item.category === category) {
        byRank.set(item.rank, item);
      }
    }
    return REVEAL_ORDER.map((rank) => byRank.get(rank)).filter(
      (item): item is YearRecapEntryDTO => Boolean(item)
    );
  }, [entries, category]);

  const secondaryEntries = useMemo(
    () => orderedEntries.filter((e) => e.rank !== 1),
    [orderedEntries]
  );
  const heroEntry = useMemo(
    () => orderedEntries.find((e) => e.rank === 1) ?? null,
    [orderedEntries]
  );

  const unopenedEntries = useMemo(
    () => orderedEntries.filter((e) => !openedRanks.has(e.rank)),
    [orderedEntries, openedRanks]
  );

  const commitOpened = useCallback((updater: (prev: Set<number>) => Set<number>) => {
    setLocalOpenedRanks((prev) => updater(prev));
  }, []);

  const reportViewedRanks = useCallback(
    (ranks: YearRecapRank[]) => {
      if (isPreviewMode || !onEntriesViewedRef.current) return;
      const unseen = ranks.filter((r) => !reportedRanksRef.current.has(r));
      if (unseen.length === 0) return;
      const callScopeKey = reportedScopeKeyRef.current;
      for (const r of unseen) {
        reportedRanksRef.current.add(r);
      }
      Promise.resolve(onEntriesViewedRef.current(unseen)).catch(() => {
        if (reportedScopeKeyRef.current !== callScopeKey) return;
        for (const r of unseen) {
          reportedRanksRef.current.delete(r);
        }
        setLocalOpenedRanks((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const r of unseen) {
            if (next.delete(r)) changed = true;
          }
          return changed ? next : prev;
        });
      });
    },
    [isPreviewMode]
  );

  const closeSpotlight = useCallback(() => {
    const current = spotlightRef.current;
    if (!current || current.phase === 'collapsing') return;

    const targetEl = boxRefs.current.get(current.entry.rank);
    const liveRect = targetEl ? targetEl.getBoundingClientRect() : current.originRect;
    const refW = current.entry.rank === 1 ? Math.min(window.innerWidth - 32, 896) : Math.min(window.innerWidth - 32, 768);
    const refH = Math.min(window.innerHeight * 0.72, 460);
    const targetOffset = computeCenterDelta(
      { left: liveRect.left, top: liveRect.top, width: liveRect.width, height: liveRect.height },
      refW,
      refH
    );

    const rank = current.entry.rank;
    if (current.mode === 'unwrap') {
      commitOpened((prev) => (prev.has(rank) ? prev : new Set(prev).add(rank)));
      reportViewedRanks([rank]);
    }
    setSpotlight((prev) =>
      prev && prev.entry.rank === rank
        ? { ...prev, phase: 'collapsing', targetOffset }
        : prev
    );

    const collapseMs = festiveMotionEnabled ? COLLAPSE_DURATION_MS : 110;
    const timerId = window.setTimeout(() => {
      setSpotlight((prev) => (prev && prev.entry.rank === rank ? null : prev));
      setJustLandedRank(rank);
      const settleId = window.setTimeout(() => {
        setJustLandedRank((r) => (r === rank ? null : r));
      }, 650);
      stageTimersRef.current.push(settleId);
    }, collapseMs);
    stageTimersRef.current.push(timerId);
  }, [festiveMotionEnabled, commitOpened, reportViewedRanks]);

  // Escape closes spotlight cleanly
  useEffect(() => {
    if (!spotlight || spotlight.phase !== 'revealed') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSpotlight();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [spotlight, closeSpotlight]);

  const openEntryInSpotlight = useCallback(
    (rank: YearRecapRank, mode: 'unwrap' | 'inspect') => {
      if (spotlightRef.current) return;
      const entry = orderedEntries.find((e) => e.rank === rank);
      if (!entry) return;
      if (mode === 'unwrap' && openedRanks.has(rank)) return;

      const el = boxRefs.current.get(rank);
      const domRect = el?.getBoundingClientRect();
      const originRect: RectSnapshot = domRect
        ? { left: domRect.left, top: domRect.top, width: domRect.width, height: domRect.height }
        : getFallbackRect();

      const fireCenterBurst = () => {
        onBurst(
          window.innerWidth / 2,
          window.innerHeight / 2,
          rank === 1 ? 'grand' : 'soft'
        );
        if (rank === 1) {
          onGrandFinale();
        }
      };

      if (mode === 'inspect' || !festiveMotionEnabled) {
        if (mode === 'unwrap') {
          commitOpened((prev) => new Set(prev).add(rank));
          reportViewedRanks([rank]);
        }
        setSpotlight({
          entry,
          phase: 'revealed',
          mode,
          originRect,
          targetOffset: { x: 0, y: 0, scaleX: 0.4, scaleY: 0.4 },
        });
        return;
      }

      // Dramatic arc rise -> center burst -> full-screen reveal
      setSpotlight({
        entry,
        phase: 'rising',
        mode: 'unwrap',
        originRect,
        targetOffset: { x: 0, y: 0, scaleX: 0.4, scaleY: 0.4 },
      });

      const timerId = window.setTimeout(() => {
        fireCenterBurst();
        commitOpened((prev) => new Set(prev).add(rank));
        reportViewedRanks([rank]);
        setSpotlight((prev) =>
          prev && prev.entry.rank === rank ? { ...prev, phase: 'revealed' } : prev
        );
      }, RISE_DURATION_MS);
      stageTimersRef.current.push(timerId);
    },
    [orderedEntries, openedRanks, festiveMotionEnabled, onBurst, onGrandFinale, commitOpened, reportViewedRanks]
  );

  const triggerUnwrapRank = useCallback(
    (rank: YearRecapRank) => openEntryInSpotlight(rank, 'unwrap'),
    [openEntryInSpotlight]
  );

  const triggerInspectRank = useCallback(
    (rank: YearRecapRank) => openEntryInSpotlight(rank, 'inspect'),
    [openEntryInSpotlight]
  );

  // Sequential Auto-Unwrap (5 -> 4 -> 3 -> 2 -> 1)
  useEffect(() => {
    if (!isAutoPlaying) return;

    // If a gift is currently revealed in spotlight, hold briefly then collapse it back to its slot
    if (spotlight) {
      if (spotlight.phase === 'revealed') {
        const holdMs = spotlight.entry.rank === 1 ? AUTO_HOLD_HERO_MS : AUTO_HOLD_MS;
        const timerId = window.setTimeout(() => {
          closeSpotlight();
        }, holdMs);
        return () => window.clearTimeout(timerId);
      }
      return;
    }

    const nextToOpen = orderedEntries.find((e) => !openedRanks.has(e.rank));
    if (!nextToOpen) {
      setIsAutoPlaying(false);
      return;
    }

    const delayMs = openedRanks.size === 0 ? 180 : 420;
    const timerId = window.setTimeout(() => {
      const targetEl = boxRefs.current.get(nextToOpen.rank);
      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        if (rect.top < 80 || rect.bottom > window.innerHeight - 40) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      triggerUnwrapRank(nextToOpen.rank);
    }, delayMs);

    return () => window.clearTimeout(timerId);
  }, [isAutoPlaying, spotlight, orderedEntries, openedRanks, triggerUnwrapRank, closeSpotlight]);

  const handleOpenAll = () => {
    setIsAutoPlaying(false);
    setSpotlight(null);
    clearStageTimers();
    const hasHero = orderedEntries.some((e) => e.rank === 1 && !openedRanks.has(1));
    const allRanks = orderedEntries.map((e) => e.rank);
    commitOpened(() => new Set(allRanks));
    reportViewedRanks(allRanks);
    if (festiveMotionEnabled && unopenedEntries.length > 0) {
      if (hasHero) {
        onGrandFinale();
      } else {
        onBurst(window.innerWidth / 2, window.innerHeight * 0.35, 'grand');
      }
    }
  };

  const handleRewrapAll = () => {
    setIsAutoPlaying(false);
    setSpotlight(null);
    setJustLandedRank(null);
    clearStageTimers();
    commitOpened(() => new Set());
  };

  if (orderedEntries.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#141419]/80 px-6 py-12 text-center">
        <div className="mx-auto w-12 h-12 rounded-xl border border-white/10 bg-[#1D1D24] flex items-center justify-center text-[#9A968E] mb-4">
          {getCategoryIcon(category, 'w-5 h-5')}
        </div>
        <p className="font-display text-xl text-[#F5F3EE]">
          В категории «{YEAR_RECAP_CATEGORY_LABELS[category]}» пока пусто
        </p>
        <p className="mt-1.5 text-sm text-[#9A968E]">
          {memberUsername} ещё не добавил(а) подарки для этой категории за {year} год.
        </p>
      </div>
    );
  }

  const openedCount = orderedEntries.length - unopenedEntries.length;
  const allOpened = unopenedEntries.length === 0;

  return (
    <div className="space-y-6">
      {/* Stage controls ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#D4A853]">
            {getCategoryIcon(category, 'w-3.5 h-3.5')}
            <span>{YEAR_RECAP_CATEGORY_LABELS[category]}</span>
            <span className="text-white/25">·</span>
            <span className="font-mono text-[#9A968E] tabular-nums">
              Открыто {openedCount} из {orderedEntries.length}
            </span>
          </div>
          <p className="text-sm text-[#9A968E]">
            {allOpened
              ? `Все подарки участника ${memberUsername} в этой категории распакованы. Нажмите на любую карточку, чтобы развернуть её снова.`
              : 'Нажимайте на коробки в любом порядке или запустите авто-распаковку от 5-го места к 1-му.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!allOpened && (
            <button
              type="button"
              onClick={() => setIsAutoPlaying((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {isAutoPlaying ? (
                <>
                  <Pause className="w-4 h-4" />
                  <span>Пауза</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>Авто-распаковка (5 → 1)</span>
                </>
              )}
            </button>
          )}

          {!allOpened && (
            <button
              type="button"
              onClick={handleOpenAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/14 bg-[#1D1D24] hover:border-[#D4A853]/50 text-[#F5F3EE] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-4 h-4 text-[#D4A853]" />
              <span>Открыть все</span>
            </button>
          )}

          {isPreviewMode && openedCount > 0 && (
            <button
              type="button"
              onClick={handleRewrapAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 bg-transparent hover:bg-white/[0.04] text-[#9A968E] hover:text-[#F5F3EE] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Упаковать снова</span>
            </button>
          )}
        </div>
      </div>

      {/* Countdown gifts 5 -> 4 -> 3 -> 2 */}
      {secondaryEntries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {secondaryEntries.map((entry) => (
            <GiftBoxCard
              key={entry.rank}
              entry={entry}
              isOpened={openedRanks.has(entry.rank)}
              isSpotlighted={spotlight?.entry.rank === entry.rank}
              justLanded={justLandedRank === entry.rank}
              festiveMotionEnabled={festiveMotionEnabled}
              isHeroRank={false}
              boxRef={(el) => {
                if (el) boxRefs.current.set(entry.rank, el);
                else boxRefs.current.delete(entry.rank);
              }}
              onClickUnwrap={triggerUnwrapRank}
              onClickInspect={triggerInspectRank}
            />
          ))}
        </div>
      )}

      {/* Grand Climax: Rank #1 Centerpiece */}
      {heroEntry && (
        <div className="pt-2">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4A853]/40 to-transparent" />
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.22em] text-[#D4A853]">
              <Sparkles className="w-3.5 h-3.5" />
              Главный выбор · 1 место
            </span>
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4A853]/40 to-transparent" />
          </div>

          <GiftBoxCard
            entry={heroEntry}
            isOpened={openedRanks.has(heroEntry.rank)}
            isSpotlighted={spotlight?.entry.rank === heroEntry.rank}
            justLanded={justLandedRank === heroEntry.rank}
            festiveMotionEnabled={festiveMotionEnabled}
            isHeroRank={true}
            boxRef={(el) => {
              if (el) boxRefs.current.set(heroEntry.rank, el);
              else boxRefs.current.delete(heroEntry.rank);
            }}
            onClickUnwrap={triggerUnwrapRank}
            onClickInspect={triggerInspectRank}
          />
        </div>
      )}

      {/* Center-stage full-screen unwrap spotlight */}
      {spotlight && typeof document !== 'undefined' && (
        <GiftSpotlightOverlay
          spotlight={spotlight}
          memberUsername={memberUsername}
          category={category}
          year={year}
          festiveMotionEnabled={festiveMotionEnabled}
          isAutoPlaying={isAutoPlaying}
          onClose={closeSpotlight}
        />
      )}
    </div>
  );
}

