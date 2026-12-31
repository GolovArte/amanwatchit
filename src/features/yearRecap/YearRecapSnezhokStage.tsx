import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { YearRecapCategory } from '../../types';
import { useMascotEnabled } from '../mascot/useMascotEnabled';

export type NewYearSnezhokPose =
  | 'sit_a'
  | 'sit_b'
  | 'jump_air'
  | 'bounce_crouch'
  | 'typewriter_idle'
  | 'typewriter_type_a'
  | 'typewriter_type_b'
  | 'fear_shock'
  | 'flee_run_1'
  | 'flee_run_2';

export const NEW_YEAR_SNEZHOK_SPRITE_URLS: Record<NewYearSnezhokPose, string> = {
  sit_a: '/assets/mascot/snezhok_ny_sit_a.webp',
  sit_b: '/assets/mascot/snezhok_ny_sit_b.webp',
  jump_air: '/assets/mascot/snezhok_ny_jump_air.webp',
  bounce_crouch: '/assets/mascot/snezhok_ny_bounce_crouch.webp',
  typewriter_idle: '/assets/mascot/snezhok_ny_typewriter_idle.webp',
  typewriter_type_a: '/assets/mascot/snezhok_ny_typewriter_type_a.webp',
  typewriter_type_b: '/assets/mascot/snezhok_ny_typewriter_type_b.webp',
  fear_shock: '/assets/mascot/snezhok_ny_fear_shock.webp',
  flee_run_1: '/assets/mascot/snezhok_ny_flee_run_1.webp',
  flee_run_2: '/assets/mascot/snezhok_ny_flee_run_2.webp',
};

const CANVAS_RES = 320;
const SEAT_ANCHOR_RATIO = 0.61;
const JUMP_DURATION_MS = 460;
const RETURN_JUMP_DURATION_MS = 540;
const TITLE_JUMP_DURATION_MS = 270;
const BOUNCE_CROUCH_DURATION_MS = 160;
const TYPEWRITER_JUMP_DURATION_MS = 340;
const TYPING_ACTIVE_WINDOW_MS = 460;
const FEAR_SHOCK_DURATION_MS = 540;
const FLEE_SPEED_PX_PER_SEC = 1180;
const FLEE_FRAME_INTERVAL_MS = 95;

type MascotPhase =
  | 'sitting_category'
  | 'sitting_modal'
  | 'bouncing_title'
  | 'sitting_typewriter'
  | 'jumping'
  | 'fear_shock'
  | 'fleeing'
  | 'fled_hidden';

interface CachedSprite {
  img: HTMLImageElement;
  bitmap: ImageBitmap | null;
}

const spriteCache = new Map<NewYearSnezhokPose, CachedSprite>();
let preloadStarted = false;

function preloadNewYearSnezhokSprites(): void {
  if (preloadStarted || typeof Image === 'undefined') return;
  preloadStarted = true;
  (Object.entries(NEW_YEAR_SNEZHOK_SPRITE_URLS) as [NewYearSnezhokPose, string][]).forEach(
    ([pose, url]) => {
      const img = new Image();
      img.decoding = 'sync';
      const entry: CachedSprite = { img, bitmap: null };
      const promote = () => {
        if (entry.bitmap || typeof createImageBitmap !== 'function') return;
        if (!img.complete || img.naturalWidth <= 0) return;
        createImageBitmap(img)
          .then((bmp) => {
            if (!entry.bitmap) entry.bitmap = bmp;
            else bmp.close();
          })
          .catch(() => {
            // Fallback to HTMLImageElement seamlessly
          });
      };
      img.addEventListener('load', promote, { once: true });
      img.src = url;
      if (img.complete && img.naturalWidth > 0) promote();
      spriteCache.set(pose, entry);
    }
  );
}

function getReadySource(pose: NewYearSnezhokPose): {
  source: CanvasImageSource;
  width: number;
  height: number;
  entry: CachedSprite;
  usedBitmap: boolean;
} | null {
  const entry = spriteCache.get(pose);
  if (!entry) return null;
  if (entry.bitmap && entry.bitmap.width > 0 && entry.bitmap.height > 0) {
    return {
      source: entry.bitmap,
      width: entry.bitmap.width,
      height: entry.bitmap.height,
      entry,
      usedBitmap: true,
    };
  }
  if (entry.img.complete && entry.img.naturalWidth > 0 && entry.img.naturalHeight > 0) {
    return {
      source: entry.img,
      width: entry.img.naturalWidth,
      height: entry.img.naturalHeight,
      entry,
      usedBitmap: false,
    };
  }
  return null;
}

function drawNewYearSnezhokSource(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  pose: NewYearSnezhokPose,
  facingLeft: boolean,
  legSwingDeg: number,
  upperTiltDeg: number
): void {
  ctx.clearRect(0, 0, CANVAS_RES, CANVAS_RES);
  ctx.save();
  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (facingLeft) {
      ctx.translate(CANVAS_RES, 0);
      ctx.scale(-1, 1);
    }

    const isSitting = pose === 'sit_a' || pose === 'sit_b';
    if (isSitting && (Math.abs(legSwingDeg) > 0.05 || Math.abs(upperTiltDeg) > 0.05)) {
      const splitY = Math.round(CANVAS_RES * SEAT_ANCHOR_RATIO);
      const pivotX = CANVAS_RES * 0.52;

      // 1. Dangling legs pivoted smoothly at the hips
      ctx.save();
      try {
        ctx.translate(pivotX, splitY);
        ctx.rotate((legSwingDeg * Math.PI) / 180);
        ctx.translate(-pivotX, -splitY);
        ctx.drawImage(
          source,
          0,
          splitY - 2,
          width,
          height - (splitY - 2),
          0,
          splitY - 2,
          CANVAS_RES,
          CANVAS_RES - (splitY - 2)
        );
      } finally {
        ctx.restore();
      }

      // 2. Solid upper body + winter coat + resting palms
      ctx.save();
      try {
        ctx.translate(pivotX, splitY);
        ctx.rotate((upperTiltDeg * Math.PI) / 180);
        ctx.translate(-pivotX, -splitY);
        ctx.drawImage(source, 0, 0, width, splitY + 4, 0, 0, CANVAS_RES, splitY + 4);
      } finally {
        ctx.restore();
      }
    } else {
      ctx.drawImage(source, 0, 0, CANVAS_RES, CANVAS_RES);
    }
  } finally {
    ctx.restore();
  }
}

function drawNewYearSnezhokFrame(
  ctx: CanvasRenderingContext2D,
  pose: NewYearSnezhokPose,
  facingLeft: boolean,
  legSwingDeg: number,
  upperTiltDeg: number
): boolean {
  const ready = getReadySource(pose);
  if (!ready) return false;

  try {
    drawNewYearSnezhokSource(
      ctx,
      ready.source,
      ready.width,
      ready.height,
      pose,
      facingLeft,
      legSwingDeg,
      upperTiltDeg
    );
    return true;
  } catch {
    if (ready.usedBitmap) {
      ready.entry.bitmap = null;
      const fallback = getReadySource(pose);
      if (fallback) {
        try {
          drawNewYearSnezhokSource(
            ctx,
            fallback.source,
            fallback.width,
            fallback.height,
            pose,
            facingLeft,
            legSwingDeg,
            upperTiltDeg
          );
          return true;
        } catch {
          return false;
        }
      }
    }
    return false;
  }
}

interface AnchorCoords {
  x: number;
  y: number;
  inViewport: boolean;
}

function queryCategoryAnchor(category: YearRecapCategory): AnchorCoords | null {
  const el =
    document.querySelector<HTMLElement>(
      `[data-recap-snezhok-cat="${category}"][data-recap-snezhok-active="1"]`
    ) ?? document.querySelector<HTMLElement>(`[data-recap-snezhok-cat="${category}"]`);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const inViewport =
    rect.bottom > -24 &&
    rect.top < window.innerHeight + 24 &&
    rect.right > -24 &&
    rect.left < window.innerWidth + 24;
  return {
    x: rect.left + rect.width * 0.5,
    y: rect.top + 3,
    inViewport,
  };
}

function queryModalAnchor(): AnchorCoords | null {
  const el = document.querySelector<HTMLElement>('[data-recap-snezhok-modal="1"]');
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  // Sit on the top edge near the right-center, safely left of the close (X) button
  const safeOffsetFromRight = Math.min(Math.max(96, rect.width * 0.22), 148);
  return {
    x: Math.max(rect.left + 84, rect.right - safeOffsetFromRight),
    y: rect.top + 4,
    inViewport: rect.bottom > 0 && rect.top < window.innerHeight,
  };
}

function queryNoteAnchor(): AnchorCoords | null {
  const el = document.querySelector<HTMLElement>('[data-recap-snezhok-note="1"]');
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  // Sit perched at the top-right edge of the note textarea, facing inward so the text stays unobstructed
  const offsetFromRight = Math.min(Math.max(46, rect.width * 0.14), 68);
  return {
    x: Math.max(rect.left + 56, rect.right - offsetFromRight),
    y: rect.top + 4,
    inViewport: rect.bottom > 0 && rect.top < window.innerHeight,
  };
}

interface DustPuff {
  id: number;
  x: number;
  y: number;
  kind: 'snow' | 'dust';
}

interface TypedGlyph {
  id: number;
  x: number;
  y: number;
  char: string;
  dx: number;
  rot: number;
}

const FloatingTypedGlyph: React.FC<{ glyph: TypedGlyph }> = ({ glyph }) => {
  const [launched, setLaunched] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setLaunched(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return (
    <span
      style={{
        left: `${glyph.x}px`,
        top: `${glyph.y}px`,
        transform: launched
          ? `translate3d(${glyph.dx}px, -38px, 0) rotate(${glyph.rot}deg) scale(1.12)`
          : 'translate3d(0, 0, 0) rotate(0deg) scale(0.72)',
        opacity: launched ? 0 : 1,
        transition: 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 620ms ease-out',
      }}
      className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none font-mono font-bold text-xs text-[#F5D27B] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
    >
      {glyph.char}
    </span>
  );
};

export interface SnezhokTitleSelectEvent {
  seq: number;
  x: number;
  y: number;
}

export interface SnezhokNoteTypeEvent {
  seq: number;
  char: string;
}

export interface YearRecapSnezhokStageProps {
  /** Current top-level Year Recap tab ('my' | 'members' | 'summary'). */
  activeTab: 'my' | 'members' | 'summary';
  /** Currently active category tab in the visible view. */
  activeCategory: YearRecapCategory;
  /** Whether "У меня дед мусульманин" is currently checked on the active category. */
  isActiveCategoryPartial: boolean;
  /** Whether the title-selection SlotEditorModal is open inside MyTopFiveEditor. */
  isModalOpen: boolean;
  /** Incremented whenever the user checks "У меня дед мусульманин" ON. */
  fearTriggerSeq: number;
  /** Fired when user selects a title from the SlotEditorModal search results. */
  titleSelectEvent?: SnezhokTitleSelectEvent | null;
  /** Fired whenever user types in the SlotEditorModal note textarea. */
  noteTypeEvent?: SnezhokNoteTypeEvent | null;
}

interface InternalJump {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
  arcHeight: number;
  target: 'category' | 'modal' | 'title_bounce' | 'typewriter';
}

export const YearRecapSnezhokStage: React.FC<YearRecapSnezhokStageProps> = ({
  activeTab,
  activeCategory,
  isActiveCategoryPartial,
  isModalOpen,
  fearTriggerSeq,
  titleSelectEvent = null,
  noteTypeEvent = null,
}) => {
  const { snezhokEnabled: enabled, isDesktop, prefersReducedMotion } = useMascotEnabled();
  const sizePx = isDesktop ? 90 : 72;

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shockBadgeRef = useRef<HTMLDivElement | null>(null);

  const [puffs, setPuffs] = useState<DustPuff[]>([]);
  const [glyphs, setGlyphs] = useState<TypedGlyph[]>([]);
  const nextPuffIdRef = useRef(1);
  const nextGlyphIdRef = useRef(1);

  const phaseRef = useRef<MascotPhase>('sitting_category');
  const posRef = useRef<{ x: number; y: number; initialized: boolean }>({
    x: 0,
    y: 0,
    initialized: false,
  });
  const facingLeftRef = useRef<boolean>(false);
  const jumpRef = useRef<InternalJump | null>(null);
  const bounceStartMsRef = useRef<number>(0);
  const lastTypeMsRef = useRef<number>(0);
  const typeStrokeCountRef = useRef<number>(0);
  const fearStartMsRef = useRef<number>(0);
  const fleeStartMsRef = useRef<number>(0);
  const lastDustMsRef = useRef<number>(0);
  const fledFromCategoryRef = useRef<YearRecapCategory | null>(null);

  const prevCategoryRef = useRef<YearRecapCategory>(activeCategory);
  const prevTabRef = useRef<'my' | 'members' | 'summary'>(activeTab);
  const prevModalOpenRef = useRef<boolean>(isModalOpen);
  const prevFearSeqRef = useRef<number>(fearTriggerSeq);
  const prevTitleSelectSeqRef = useRef<number>(titleSelectEvent?.seq ?? 0);
  const prevNoteTypeSeqRef = useRef<number>(noteTypeEvent?.seq ?? 0);

  const lastSitToggleRef = useRef<{ nextSwapMs: number; isWink: boolean }>({
    nextSwapMs: 0,
    isWink: false,
  });

  const activeCategoryRef = useRef(activeCategory);
  activeCategoryRef.current = activeCategory;
  const isActiveCategoryPartialRef = useRef(isActiveCategoryPartial);
  isActiveCategoryPartialRef.current = isActiveCategoryPartial;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const isModalOpenRef = useRef(isModalOpen);
  isModalOpenRef.current = isModalOpen;
  const sizePxRef = useRef(sizePx);
  sizePxRef.current = sizePx;

  const spawnPuff = (x: number, y: number, kind: 'snow' | 'dust') => {
    const id = nextPuffIdRef.current++;
    setPuffs((prev) => [...prev.slice(-8), { id, x, y, kind }]);
    window.setTimeout(() => {
      setPuffs((prev) => prev.filter((item) => item.id !== id));
    }, 520);
  };

  const spawnTypedGlyph = (x: number, y: number, rawChar: string) => {
    const trimmed = rawChar.trim();
    const displayChar = trimmed.length > 0 ? trimmed.slice(0, 1) : '✦';
    const id = nextGlyphIdRef.current++;
    const dx = -16 + Math.random() * 24;
    const rot = -18 + Math.random() * 36;
    setGlyphs((prev) => [...prev.slice(-9), { id, x, y, char: displayChar, dx, rot }]);
    window.setTimeout(() => {
      setGlyphs((prev) => prev.filter((item) => item.id !== id));
    }, 660);
  };

  useEffect(() => {
    preloadNewYearSnezhokSprites();
  }, []);

  // React to "У меня дед мусульманин" fear trigger
  useEffect(() => {
    if (!enabled) return;
    if (fearTriggerSeq === prevFearSeqRef.current) return;
    prevFearSeqRef.current = fearTriggerSeq;

    // If she already fled off-screen or is currently fleeing, stay fled
    if (
      phaseRef.current === 'fled_hidden' ||
      phaseRef.current === 'fleeing' ||
      phaseRef.current === 'fear_shock'
    ) {
      return;
    }

    const now = performance.now();
    if (!posRef.current.initialized) {
      const anchor = queryCategoryAnchor(activeCategoryRef.current);
      if (anchor) {
        posRef.current = { x: anchor.x, y: anchor.y, initialized: true };
      }
    }

    fledFromCategoryRef.current = activeCategoryRef.current;
    jumpRef.current = null;
    facingLeftRef.current = false;
    fearStartMsRef.current = now;
    phaseRef.current = 'fear_shock';
  }, [fearTriggerSeq, enabled]);

  // React to category switches (jumps to new category, OR returns from fled_hidden when switching to a different category)
  useEffect(() => {
    if (!enabled) return;
    const prevCat = prevCategoryRef.current;
    if (prevCat === activeCategory) return;
    prevCategoryRef.current = activeCategory;

    const now = performance.now();
    let cancelled = false;
    let rafId = 0;

    if (
      phaseRef.current === 'fled_hidden' ||
      phaseRef.current === 'fleeing' ||
      phaseRef.current === 'fear_shock'
    ) {
      if (fledFromCategoryRef.current !== null && activeCategory === fledFromCategoryRef.current) {
        return;
      }
      fledFromCategoryRef.current = null;
      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const target = queryCategoryAnchor(activeCategory);
        if (!target) {
          phaseRef.current = 'sitting_category';
          posRef.current.initialized = false;
          return;
        }
        const entryX = Math.min(window.innerWidth + 40, target.x + 240);
        const entryY = Math.max(64, target.y - 24);
        posRef.current = { x: entryX, y: entryY, initialized: true };
        facingLeftRef.current = entryX > target.x;
        jumpRef.current = {
          fromX: entryX,
          fromY: entryY,
          toX: target.x,
          toY: target.y,
          startMs: performance.now(),
          durationMs: prefersReducedMotion ? 10 : RETURN_JUMP_DURATION_MS,
          arcHeight: 74,
          target: 'category',
        };
        phaseRef.current = 'jumping';
      });
      return () => {
        cancelled = true;
        if (rafId !== 0) window.cancelAnimationFrame(rafId);
      };
    }

    if (phaseRef.current === 'sitting_category' || phaseRef.current === 'jumping') {
      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const target = queryCategoryAnchor(activeCategory);
        if (!target) return;
        const fromX = posRef.current.initialized ? posRef.current.x : target.x;
        const fromY = posRef.current.initialized ? posRef.current.y : target.y;
        const dist = Math.hypot(target.x - fromX, target.y - fromY);
        if (dist < 10 || prefersReducedMotion) {
          posRef.current = { x: target.x, y: target.y, initialized: true };
          phaseRef.current = 'sitting_category';
          jumpRef.current = null;
          return;
        }
        facingLeftRef.current = target.x < fromX;
        jumpRef.current = {
          fromX,
          fromY,
          toX: target.x,
          toY: target.y,
          startMs: now,
          durationMs: Math.min(540, Math.max(360, JUMP_DURATION_MS + dist * 0.2)),
          arcHeight: Math.min(92, Math.max(46, dist * 0.28)),
          target: 'category',
        };
        phaseRef.current = 'jumping';
      });
      return () => {
        cancelled = true;
        if (rafId !== 0) window.cancelAnimationFrame(rafId);
      };
    }
  }, [activeCategory, enabled, prefersReducedMotion]);

  // React to top-level tab change (my <-> members <-> summary)
  useEffect(() => {
    if (!enabled) return;
    if (prevTabRef.current === activeTab) return;
    prevTabRef.current = activeTab;

    if (
      phaseRef.current === 'fled_hidden' ||
      phaseRef.current === 'fleeing' ||
      phaseRef.current === 'fear_shock'
    ) {
      return;
    }

    if (activeTab === 'summary') {
      jumpRef.current = null;
      return;
    }

    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const target = queryCategoryAnchor(activeCategoryRef.current);
      if (target) {
        posRef.current = { x: target.x, y: target.y, initialized: true };
        phaseRef.current = 'sitting_category';
        jumpRef.current = null;
      }
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [activeTab, enabled]);

  // React to "Выбрать" / edit SlotEditorModal opening & closing
  useEffect(() => {
    if (!enabled) return;
    if (prevModalOpenRef.current === isModalOpen) return;
    prevModalOpenRef.current = isModalOpen;

    const isFledState =
      phaseRef.current === 'fled_hidden' ||
      phaseRef.current === 'fleeing' ||
      phaseRef.current === 'fear_shock';

    let cancelled = false;
    let rafId = 0;

    if (isModalOpen) {
      // If she fled because of "У меня дед мусульманин", she returns ONLY when the user unchecked it and opens the add-title modal!
      if (isFledState) {
        if (isActiveCategoryPartialRef.current) {
          return;
        }
        fledFromCategoryRef.current = null;
      }

      const returningFromFled = isFledState;
      let attempts = 0;
      const tryJumpToModal = () => {
        if (cancelled) return;
        const modalAnchor = queryModalAnchor();
        if (!modalAnchor) {
          attempts += 1;
          if (attempts < 10) {
            rafId = window.requestAnimationFrame(tryJumpToModal);
          }
          return;
        }
        const fromX = returningFromFled
          ? Math.min(window.innerWidth + 36, modalAnchor.x + 190)
          : posRef.current.initialized
            ? posRef.current.x
            : modalAnchor.x - 120;
        const fromY = returningFromFled
          ? Math.max(44, modalAnchor.y - 36)
          : posRef.current.initialized
            ? posRef.current.y
            : modalAnchor.y + 80;
        const dist = Math.hypot(modalAnchor.x - fromX, modalAnchor.y - fromY);
        facingLeftRef.current = modalAnchor.x < fromX;

        if (prefersReducedMotion) {
          posRef.current = { x: modalAnchor.x, y: modalAnchor.y, initialized: true };
          phaseRef.current = 'sitting_modal';
          jumpRef.current = null;
          return;
        }

        posRef.current = { x: fromX, y: fromY, initialized: true };
        jumpRef.current = {
          fromX,
          fromY,
          toX: modalAnchor.x,
          toY: modalAnchor.y,
          startMs: performance.now(),
          durationMs: returningFromFled
            ? RETURN_JUMP_DURATION_MS
            : Math.min(540, Math.max(400, JUMP_DURATION_MS + dist * 0.14)),
          arcHeight: returningFromFled ? 78 : Math.min(110, Math.max(60, dist * 0.25)),
          target: 'modal',
        };
        phaseRef.current = 'jumping';
      };
      rafId = window.requestAnimationFrame(tryJumpToModal);
    } else {
      if (isFledState) {
        return;
      }
      // Modal closed -> leap from current spot (modal rim or typewriter) straight onto the active category tab!
      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const catAnchor = queryCategoryAnchor(activeCategoryRef.current);
        if (!catAnchor) {
          phaseRef.current = 'sitting_category';
          jumpRef.current = null;
          return;
        }
        const fromX = posRef.current.initialized ? posRef.current.x : catAnchor.x;
        const fromY = posRef.current.initialized ? posRef.current.y : catAnchor.y;
        const dist = Math.hypot(catAnchor.x - fromX, catAnchor.y - fromY);
        facingLeftRef.current = catAnchor.x < fromX;
        if (prefersReducedMotion || dist < 12) {
          posRef.current = { x: catAnchor.x, y: catAnchor.y, initialized: true };
          phaseRef.current = 'sitting_category';
          jumpRef.current = null;
          return;
        }
        jumpRef.current = {
          fromX,
          fromY,
          toX: catAnchor.x,
          toY: catAnchor.y,
          startMs: performance.now(),
          durationMs: Math.min(540, Math.max(380, JUMP_DURATION_MS + dist * 0.14)),
          arcHeight: Math.min(104, Math.max(54, dist * 0.24)),
          target: 'category',
        };
        phaseRef.current = 'jumping';
      });
    }

    return () => {
      cancelled = true;
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [isModalOpen, enabled, prefersReducedMotion]);

  // React to selecting a title in SlotEditorModal -> leap onto the clicked title row, bounce off, land at typewriter!
  useEffect(() => {
    if (!enabled || !titleSelectEvent) return;
    if (titleSelectEvent.seq === prevTitleSelectSeqRef.current) return;
    prevTitleSelectSeqRef.current = titleSelectEvent.seq;

    if (!isModalOpenRef.current) return;
    if (
      phaseRef.current === 'fled_hidden' ||
      phaseRef.current === 'fleeing' ||
      phaseRef.current === 'fear_shock'
    ) {
      return;
    }

    if (prefersReducedMotion) {
      const noteAnchor = queryNoteAnchor();
      if (noteAnchor) {
        posRef.current = { x: noteAnchor.x, y: noteAnchor.y, initialized: true };
        phaseRef.current = 'sitting_typewriter';
        jumpRef.current = null;
      }
      return;
    }

    const fromX = posRef.current.initialized ? posRef.current.x : titleSelectEvent.x;
    const fromY = posRef.current.initialized ? posRef.current.y : titleSelectEvent.y - 90;
    const dist = Math.hypot(titleSelectEvent.x - fromX, titleSelectEvent.y - fromY);
    facingLeftRef.current = titleSelectEvent.x < fromX;
    jumpRef.current = {
      fromX,
      fromY,
      toX: titleSelectEvent.x,
      toY: titleSelectEvent.y,
      startMs: performance.now(),
      durationMs: Math.min(340, Math.max(220, TITLE_JUMP_DURATION_MS + dist * 0.14)),
      arcHeight: Math.min(72, Math.max(34, dist * 0.22)),
      target: 'title_bounce',
    };
    phaseRef.current = 'jumping';
  }, [titleSelectEvent, enabled, prefersReducedMotion]);

  // React to typing in the note textarea -> clack keys at the typewriter + spawn floating golden letters!
  useEffect(() => {
    if (!enabled || !noteTypeEvent) return;
    if (noteTypeEvent.seq === prevNoteTypeSeqRef.current) return;
    prevNoteTypeSeqRef.current = noteTypeEvent.seq;

    if (!isModalOpenRef.current) return;
    if (
      phaseRef.current === 'fled_hidden' ||
      phaseRef.current === 'fleeing' ||
      phaseRef.current === 'fear_shock'
    ) {
      return;
    }

    const now = performance.now();
    lastTypeMsRef.current = now;
    typeStrokeCountRef.current += 1;

    if (phaseRef.current === 'sitting_typewriter') {
      if (!prefersReducedMotion) {
        const curSize = sizePxRef.current;
        // Paper roller sits slightly left-up from center because she faces left at the note zone
        spawnTypedGlyph(
          posRef.current.x - curSize * 0.2,
          posRef.current.y - curSize * 0.12,
          noteTypeEvent.char
        );
      }
      return;
    }

    // If user jumped straight to typing a note (e.g. editing an existing slot) while she's on the modal rim, hop down to the typewriter!
    if (phaseRef.current === 'sitting_modal') {
      const noteAnchor = queryNoteAnchor();
      if (!noteAnchor) return;
      if (prefersReducedMotion) {
        posRef.current = { x: noteAnchor.x, y: noteAnchor.y, initialized: true };
        phaseRef.current = 'sitting_typewriter';
        jumpRef.current = null;
        return;
      }
      const fromX = posRef.current.initialized ? posRef.current.x : noteAnchor.x;
      const fromY = posRef.current.initialized ? posRef.current.y : noteAnchor.y - 120;
      const dist = Math.hypot(noteAnchor.x - fromX, noteAnchor.y - fromY);
      facingLeftRef.current = noteAnchor.x < fromX;
      jumpRef.current = {
        fromX,
        fromY,
        toX: noteAnchor.x,
        toY: noteAnchor.y,
        startMs: now,
        durationMs: Math.min(360, Math.max(250, TYPEWRITER_JUMP_DURATION_MS + dist * 0.08)),
        arcHeight: Math.min(64, Math.max(36, dist * 0.16)),
        target: 'typewriter',
      };
      phaseRef.current = 'jumping';
    }
  }, [noteTypeEvent, enabled, prefersReducedMotion]);

  // Main smooth RAF loop (60fps transforms + crisp canvas sprite rendering)
  useEffect(() => {
    if (!enabled) return;

    let rafId = 0;
    let disposed = false;
    let lastTickMs = performance.now();
    let lastDrawKey = '';

    const tick = (now: number) => {
      if (disposed) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTickMs) / 1000));
      lastTickMs = now;

      const wrapper = wrapperRef.current;
      const canvas = canvasRef.current;
      const shockBadge = shockBadgeRef.current;
      const ctx = canvas?.getContext('2d') ?? null;

      if (!wrapper || !ctx) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const phase = phaseRef.current;
      const curSize = sizePxRef.current;
      let visible = true;
      let pose: NewYearSnezhokPose = 'sit_a';
      let drawFacingLeft = facingLeftRef.current;
      let legSwingDeg = 0;
      let upperTiltDeg = 0;
      let offsetX = 0;
      let offsetY = 0;
      let rotateDeg = 0;
      let scaleX = 1;
      let scaleY = 1;
      let showShockBadge = false;

      if (
        phase === 'fled_hidden' ||
        (activeTabRef.current === 'summary' && phase !== 'fear_shock' && phase !== 'fleeing')
      ) {
        visible = false;
      } else if (phase === 'sitting_category') {
        const anchor = queryCategoryAnchor(activeCategoryRef.current);
        if (!anchor || !anchor.inViewport) {
          visible = false;
        } else {
          posRef.current = { x: anchor.x, y: anchor.y, initialized: true };
          drawFacingLeft = false;
          if (!prefersReducedMotion) {
            if (now >= lastSitToggleRef.current.nextSwapMs) {
              const nextWink = !lastSitToggleRef.current.isWink;
              lastSitToggleRef.current = {
                isWink: nextWink,
                nextSwapMs:
                  now + (nextWink ? 1200 + Math.random() * 800 : 1900 + Math.random() * 1400),
              };
            }
            pose = lastSitToggleRef.current.isWink ? 'sit_b' : 'sit_a';
            const t = now / 1000;
            legSwingDeg = Math.sin(t * 3.1) * 5.2;
            upperTiltDeg = Math.sin(t * 1.55) * 1.4;
            offsetY = Math.sin(t * 2.4) * 1.2;
          } else {
            pose = 'sit_a';
          }
        }
      } else if (phase === 'sitting_modal') {
        const anchor = queryModalAnchor();
        if (!anchor || !anchor.inViewport) {
          visible = false;
        } else {
          posRef.current = { x: anchor.x, y: anchor.y, initialized: true };
          drawFacingLeft = true;
          if (!prefersReducedMotion) {
            if (now >= lastSitToggleRef.current.nextSwapMs) {
              const nextWink = !lastSitToggleRef.current.isWink;
              lastSitToggleRef.current = {
                isWink: nextWink,
                nextSwapMs:
                  now + (nextWink ? 1100 + Math.random() * 750 : 1800 + Math.random() * 1300),
              };
            }
            pose = lastSitToggleRef.current.isWink ? 'sit_b' : 'sit_a';
            const t = now / 1000;
            legSwingDeg = Math.sin(t * 3.5) * 5.8;
            upperTiltDeg = Math.sin(t * 1.7) * 1.6;
            offsetY = Math.sin(t * 2.6) * 1.2;
          } else {
            pose = 'sit_a';
          }
        }
      } else if (phase === 'bouncing_title') {
        const elapsed = now - bounceStartMsRef.current;
        const progress = Math.min(1, elapsed / BOUNCE_CROUCH_DURATION_MS);
        pose = 'bounce_crouch';

        const noteAnchor = queryNoteAnchor() ?? queryModalAnchor();
        drawFacingLeft = noteAnchor ? noteAnchor.x < posRef.current.x : false;

        if (progress >= 1) {
          // Spring off the selected title into a parabolic arc straight to the note zone!
          spawnPuff(posRef.current.x, posRef.current.y + 8, 'dust');
          if (noteAnchor) {
            const dist = Math.hypot(
              noteAnchor.x - posRef.current.x,
              noteAnchor.y - posRef.current.y
            );
            facingLeftRef.current = noteAnchor.x < posRef.current.x;
            jumpRef.current = {
              fromX: posRef.current.x,
              fromY: posRef.current.y,
              toX: noteAnchor.x,
              toY: noteAnchor.y,
              startMs: now,
              durationMs: Math.min(410, Math.max(290, TYPEWRITER_JUMP_DURATION_MS + dist * 0.12)),
              arcHeight: Math.min(86, Math.max(52, dist * 0.24)),
              target: 'typewriter',
            };
            phaseRef.current = 'jumping';
          } else {
            phaseRef.current = 'sitting_modal';
          }
        } else if (progress < 0.65) {
          // Deep elastic landing crouch
          const sq = Math.sin((progress / 0.65) * Math.PI);
          scaleX = 1 + 0.14 * sq;
          scaleY = 1 - 0.14 * sq;
          offsetY = 6 * sq;
        } else {
          // Explosive push-off stretch
          const push = (progress - 0.65) / 0.35;
          scaleX = 1 - 0.1 * push;
          scaleY = 1 + 0.12 * push;
          offsetY = -5 * push;
        }
      } else if (phase === 'sitting_typewriter') {
        const anchor = queryNoteAnchor();
        if (!anchor || !anchor.inViewport) {
          visible = false;
        } else {
          posRef.current = { x: anchor.x, y: anchor.y, initialized: true };
          drawFacingLeft = true;
          const msSinceType = now - lastTypeMsRef.current;
          const isActivelyTyping =
            lastTypeMsRef.current > 0 && msSinceType <= TYPING_ACTIVE_WINDOW_MS;

          if (isActivelyTyping && !prefersReducedMotion) {
            // Alternate hands per keystroke + quick follow-through swap for snappy typing feel
            const followThrough = msSinceType > 110 && msSinceType < 240 ? 1 : 0;
            const strokeFrame = (typeStrokeCountRef.current + followThrough) % 2;
            pose = strokeFrame === 0 ? 'typewriter_type_a' : 'typewriter_type_b';

            // Crisp keystroke recoil pulse
            const keyPulse = Math.max(0, 1 - msSinceType / 95);
            offsetY = 2.2 * keyPulse;
            rotateDeg = (strokeFrame === 0 ? -1.8 : 1.5) * keyPulse;
            scaleX = 1.07 + 0.025 * keyPulse;
            scaleY = 1.07 - 0.025 * keyPulse;
          } else {
            pose = 'typewriter_idle';
            const t = now / 1000;
            offsetY = prefersReducedMotion ? 0 : Math.sin(t * 2.4) * 1.1;
            scaleX = 1.07;
            scaleY = 1.07;
          }
        }
      } else if (phase === 'jumping') {
        const jump = jumpRef.current;
        if (!jump) {
          phaseRef.current = isModalOpenRef.current ? 'sitting_modal' : 'sitting_category';
        } else {
          // Track live target coordinates so scrolling/resizing stays dead-on
          const liveAnchor =
            jump.target === 'modal'
              ? queryModalAnchor()
              : jump.target === 'typewriter'
                ? queryNoteAnchor()
                : jump.target === 'category'
                  ? queryCategoryAnchor(activeCategoryRef.current)
                  : null;
          if (liveAnchor) {
            jump.toX = liveAnchor.x;
            jump.toY = liveAnchor.y;
          }

          const rawT = (now - jump.startMs) / Math.max(1, jump.durationMs);
          if (rawT >= 1) {
            posRef.current = { x: jump.toX, y: jump.toY, initialized: true };
            jumpRef.current = null;

            if (jump.target === 'title_bounce') {
              bounceStartMsRef.current = now;
              phaseRef.current = 'bouncing_title';
              spawnPuff(jump.toX, jump.toY + 6, 'snow');
              pose = 'bounce_crouch';
            } else if (jump.target === 'typewriter') {
              phaseRef.current = 'sitting_typewriter';
              spawnPuff(jump.toX, jump.toY, 'snow');
              pose = 'typewriter_idle';
              drawFacingLeft = true;
              scaleX = 1.07;
              scaleY = 1.07;
            } else if (jump.target === 'modal') {
              phaseRef.current = 'sitting_modal';
              lastSitToggleRef.current = { isWink: true, nextSwapMs: now + 900 };
              spawnPuff(jump.toX, jump.toY, 'snow');
              pose = 'sit_b';
              drawFacingLeft = true;
            } else {
              phaseRef.current = 'sitting_category';
              lastSitToggleRef.current = { isWink: true, nextSwapMs: now + 900 };
              spawnPuff(jump.toX, jump.toY, 'snow');
              pose = 'sit_b';
            }
          } else {
            const easeT = 1 - Math.pow(1 - rawT, 2.2);
            const x = jump.fromX + (jump.toX - jump.fromX) * easeT;
            const linearY = jump.fromY + (jump.toY - jump.fromY) * easeT;
            const arcOffset = -4 * jump.arcHeight * rawT * (1 - rawT);
            posRef.current = { x, y: linearY + arcOffset, initialized: true };
            pose = 'jump_air';
            drawFacingLeft = jump.toX < jump.fromX;
            const tiltSign = drawFacingLeft ? -1 : 1;
            rotateDeg = tiltSign * (rawT - 0.45) * 14;
            if (rawT < 0.14) {
              scaleX = 0.92;
              scaleY = 1.09;
            } else if (rawT > 0.86) {
              scaleX = 1.08;
              scaleY = 0.92;
            }
          }
        }
      } else if (phase === 'fear_shock') {
        const elapsed = now - fearStartMsRef.current;
        pose = 'fear_shock';
        drawFacingLeft = false;
        showShockBadge = true;

        if (elapsed >= (prefersReducedMotion ? 160 : FEAR_SHOCK_DURATION_MS)) {
          fleeStartMsRef.current = now;
          lastDustMsRef.current = now;
          spawnPuff(posRef.current.x - 12, posRef.current.y + 8, 'dust');
          phaseRef.current = 'fleeing';
        } else {
          const hopT = Math.min(1, elapsed / 220);
          const hopY = -Math.sin(hopT * Math.PI) * 26;
          offsetY = hopY - 6;
          offsetX = Math.sin(elapsed * 0.085) * 4.5;
          rotateDeg = Math.sin(elapsed * 0.07) * 5.5;
          scaleX = 1.04;
          scaleY = 1.04;
        }
      } else if (phase === 'fleeing') {
        const elapsed = now - fleeStartMsRef.current;
        const speed = prefersReducedMotion ? FLEE_SPEED_PX_PER_SEC * 1.8 : FLEE_SPEED_PX_PER_SEC;
        posRef.current.x += speed * dtSec;

        const frameIdx = Math.floor(elapsed / FLEE_FRAME_INTERVAL_MS) % 2;
        pose = frameIdx === 0 ? 'flee_run_1' : 'flee_run_2';
        drawFacingLeft = false;
        showShockBadge = elapsed < 420;

        offsetY = -Math.abs(Math.sin((elapsed / FLEE_FRAME_INTERVAL_MS) * Math.PI)) * 12 - 6;
        rotateDeg = 5 + Math.sin(elapsed * 0.05) * 3;

        if (now - lastDustMsRef.current > 85 && posRef.current.x < window.innerWidth + 40) {
          lastDustMsRef.current = now;
          spawnPuff(posRef.current.x - curSize * 0.25, posRef.current.y + curSize * 0.22, 'dust');
        }

        if (posRef.current.x > window.innerWidth + curSize + 60) {
          phaseRef.current = 'fled_hidden';
          visible = false;
        }
      }

      if (!visible) {
        wrapper.style.opacity = '0';
        wrapper.style.visibility = 'hidden';
      } else {
        const seatOffsetY = curSize * SEAT_ANCHOR_RATIO;
        const leftPx = posRef.current.x - curSize / 2 + offsetX;
        const topPx = posRef.current.y - seatOffsetY + offsetY;

        wrapper.style.visibility = 'visible';
        wrapper.style.opacity = '1';
        wrapper.style.transform = `translate3d(${leftPx.toFixed(1)}px, ${topPx.toFixed(1)}px, 0) rotate(${rotateDeg.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;

        if (shockBadge) {
          shockBadge.style.opacity = showShockBadge ? '1' : '0';
          shockBadge.style.transform = showShockBadge
            ? 'translateY(0) scale(1)'
            : 'translateY(6px) scale(0.7)';
        }

        const qSwing = Math.round(legSwingDeg * 4) / 4;
        const qTilt = Math.round(upperTiltDeg * 4) / 4;
        const drawKey = `${pose}:${drawFacingLeft ? 1 : 0}:${qSwing}:${qTilt}`;
        if (drawKey !== lastDrawKey) {
          const drew = drawNewYearSnezhokFrame(ctx, pose, drawFacingLeft, legSwingDeg, upperTiltDeg);
          if (drew) {
            lastDrawKey = drawKey;
          }
        }
      }

      if (!document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (disposed || document.hidden || rafId !== 0) return;
      lastTickMs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    startLoop();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [enabled, prefersReducedMotion]);

  if (!enabled || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[65] pointer-events-none overflow-hidden select-none"
    >
      {/* Festive snow sparkles & frantic flee dust puffs */}
      {puffs.map((puff) => (
        <div
          key={puff.id}
          style={{
            left: `${puff.x}px`,
            top: `${puff.y}px`,
          }}
          className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        >
          {puff.kind === 'dust' ? (
            <div className="flex items-center gap-1 animate-ping opacity-75">
              <span className="w-3 h-3 rounded-full bg-[#F5F3EE]/65 blur-[1px]" />
              <span className="w-2 h-2 rounded-full bg-[#D4A853]/55 blur-[1px]" />
            </div>
          ) : (
            <div className="flex items-center gap-1.5 animate-ping opacity-85">
              <span className="w-2 h-2 rounded-full bg-[#F5D27B]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#E0F2FE]" />
            </div>
          )}
        </div>
      ))}

      {/* Golden typed characters floating out of the vintage typewriter */}
      {glyphs.map((glyph) => (
        <FloatingTypedGlyph key={glyph.id} glyph={glyph} />
      ))}

      {/* New Year Snezhok character container */}
      <div
        ref={wrapperRef}
        style={{
          width: `${sizePx}px`,
          height: `${sizePx}px`,
          opacity: 0,
          visibility: 'hidden',
          willChange: 'transform, opacity',
        }}
        className="fixed top-0 left-0 origin-center"
      >
        {/* Comical anime panic exclamation badge shown during fear_shock */}
        <div
          ref={shockBadgeRef}
          style={{ opacity: 0, transition: 'opacity 110ms ease-out, transform 140ms ease-out' }}
          className="absolute -top-4 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#9F1D35] border border-[#F5D27B]/80 text-[#FFF7D6] font-display font-bold text-xs tracking-wider shadow-[0_6px_18px_rgba(0,0,0,0.65)] whitespace-nowrap"
        >
          <span>ААА!!</span>
        </div>

        <canvas
          ref={canvasRef}
          width={CANVAS_RES}
          height={CANVAS_RES}
          style={{
            width: `${sizePx}px`,
            height: `${sizePx}px`,
            imageRendering: 'auto',
          }}
          className="block drop-shadow-[0_6px_14px_rgba(0,0,0,0.78)]"
        />
      </div>
    </div>,
    document.body
  );
};
