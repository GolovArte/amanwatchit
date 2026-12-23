import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, Coins, Flame, RotateCcw, Trophy } from 'lucide-react';
import { PosterImage } from '../../components/PosterImage';
import { WatchRezkaButton } from '../../components/WatchRezkaButton';
import {
  CATEGORY_LABELS,
  isGameEntry,
  isReadingEntry,
  type TitleCategory,
  type WinnerDTO,
} from '../../types';

export interface TimelineWinnerEntry {
  winner: WinnerDTO;
  winNumber: number;
  date: Date;
  formattedDate: string;
  formattedTime: string;
  isLatest: boolean;
}

interface WinnerTimelineCardProps {
  entry: TimelineWinnerEntry;
  side: 'left' | 'right';
  isReturning: boolean;
  onReturnToLots: (titleId: number, category: TitleCategory) => void;
  onSelectDetail: (entry: TimelineWinnerEntry) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function WinnerTimelineCard({
  entry,
  side,
  isReturning,
  onReturnToLots,
  onSelectDetail,
}: WinnerTimelineCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLElement | null>(null);
  const { winner, winNumber, formattedDate, formattedTime, isLatest } = entry;
  const year = winner.title.release_date ? winner.title.release_date.slice(0, 4) : null;
  const probabilityPct = Math.max(0, Math.min(100, winner.probability * 100));
  const isLeft = side === 'left';

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReducedMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    cardRef.current.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    cardRef.current.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  return (
    <motion.div
      layout="position"
      initial={
        prefersReducedMotion
          ? { opacity: 1 }
          : { opacity: 0, x: isLeft ? -28 : 28, y: 12, scale: 0.985 }
      }
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
      viewport={{ once: true, amount: 0.14 }}
      transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
      className="group/item relative grid grid-cols-1 lg:grid-cols-[1fr_72px_1fr] items-center gap-4 lg:gap-0 pl-12 sm:pl-14 lg:pl-0"
    >
      {/* Mobile/Tablet left-rail node medallion */}
      <div
        aria-hidden="true"
        className="lg:hidden absolute left-5 top-7 -translate-x-1/2 z-20 flex items-center justify-center"
      >
        <div
          className={`w-9 h-9 rounded-full border flex items-center justify-center transition-all duration-300 ${
            isLatest
              ? 'border-[#D4A853] bg-[#1C1810] text-[#D4A853] shadow-[0_0_20px_rgba(212,168,83,0.45)]'
              : 'border-[#D4A853]/45 bg-[#141419] text-[#D4A853] group-hover/item:border-[#D4A853] group-hover/item:shadow-[0_0_16px_rgba(212,168,83,0.35)]'
          }`}
        >
          {isLatest ? (
            <Trophy className="w-4 h-4" />
          ) : (
            <span className="font-mono text-[11px] font-semibold tabular-nums">
              {String(winNumber).padStart(2, '0')}
            </span>
          )}
        </div>
      </div>

      {/* Mobile horizontal hairline connector */}
      <div
        aria-hidden="true"
        className="lg:hidden absolute left-[38px] top-[45px] w-4 sm:w-6 h-px bg-gradient-to-r from-[#D4A853]/60 to-white/15 pointer-events-none"
      />

      {/* Desktop Left Slot: either Card (if side === 'left') or Archival Date Margin Callout */}
      <div className={isLeft ? 'lg:pr-6' : 'hidden lg:flex lg:flex-col lg:items-end lg:pr-8'}>
        {isLeft ? (
          <CardSurface
            cardRef={cardRef}
            entry={entry}
            year={year}
            probabilityPct={probabilityPct}
            isReturning={isReturning}
            prefersReducedMotion={Boolean(prefersReducedMotion)}
            onMouseMove={handleMouseMove}
            onReturnToLots={onReturnToLots}
            onSelectDetail={onSelectDetail}
          />
        ) : (
          <MarginDateCallout
            align="right"
            winNumber={winNumber}
            formattedDate={formattedDate}
            formattedTime={formattedTime}
            auctionId={winner.auction_id}
            auctionName={winner.auction_name}
            isLatest={isLatest}
          />
        )}
      </div>

      {/* Desktop Center Spine Node & Horizontal Connector Arms */}
      <div
        aria-hidden="true"
        className="hidden lg:flex relative items-center justify-center self-stretch"
      >
        {/* Horizontal connector arm pointing toward the card */}
        <span
          className={`absolute top-1/2 -translate-y-1/2 h-px w-7 transition-all duration-300 ${
            isLeft
              ? 'right-1/2 mr-5 bg-gradient-to-l from-[#D4A853]/75 to-white/15 group-hover/item:from-[#E5BC6B] group-hover/item:to-[#D4A853]/40'
              : 'left-1/2 ml-5 bg-gradient-to-r from-[#D4A853]/75 to-white/15 group-hover/item:from-[#E5BC6B] group-hover/item:to-[#D4A853]/40'
          }`}
        />

        {/* Medallion Node */}
        <motion.div
          initial={prefersReducedMotion ? false : { scale: 0.72, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
          className={`relative z-20 w-11 h-11 rounded-full border flex items-center justify-center transition-all duration-300 group-hover/item:scale-110 ${
            isLatest
              ? 'border-[#D4A853] bg-[#1C1810] text-[#D4A853] shadow-[0_0_26px_rgba(212,168,83,0.5)]'
              : 'border-[#D4A853]/45 bg-[#121217] text-[#D4A853] group-hover/item:border-[#D4A853] group-hover/item:bg-[#1B1710] group-hover/item:shadow-[0_0_22px_rgba(212,168,83,0.4)]'
          }`}
        >
          {/* Outer subtle halo on hover */}
          <span className="pointer-events-none absolute -inset-1.5 rounded-full border border-[#D4A853]/0 group-hover/item:border-[#D4A853]/30 transition-colors duration-300" />
          {isLatest ? (
            <Trophy className="w-4 h-4" />
          ) : (
            <span className="font-mono text-xs font-semibold tabular-nums">
              {String(winNumber).padStart(2, '0')}
            </span>
          )}
        </motion.div>
      </div>

      {/* Desktop Right Slot: either Card (if side === 'right') or Archival Date Margin Callout */}
      <div className={!isLeft ? 'lg:pl-6' : 'hidden lg:flex lg:flex-col lg:items-start lg:pl-8'}>
        {!isLeft ? (
          <CardSurface
            cardRef={cardRef}
            entry={entry}
            year={year}
            probabilityPct={probabilityPct}
            isReturning={isReturning}
            prefersReducedMotion={Boolean(prefersReducedMotion)}
            onMouseMove={handleMouseMove}
            onReturnToLots={onReturnToLots}
            onSelectDetail={onSelectDetail}
          />
        ) : (
          <MarginDateCallout
            align="left"
            winNumber={winNumber}
            formattedDate={formattedDate}
            formattedTime={formattedTime}
            auctionId={winner.auction_id}
            auctionName={winner.auction_name}
            isLatest={isLatest}
          />
        )}
      </div>
    </motion.div>
  );
}

interface MarginDateCalloutProps {
  align: 'left' | 'right';
  winNumber: number;
  formattedDate: string;
  formattedTime: string;
  auctionId: number;
  auctionName: string;
  isLatest: boolean;
}

function MarginDateCallout({
  align,
  winNumber,
  formattedDate,
  formattedTime,
  auctionId,
  auctionName,
  isLatest,
}: MarginDateCalloutProps) {
  return (
    <div
      className={`max-w-[260px] space-y-1 transition-transform duration-300 group-hover/item:translate-x-0 ${
        align === 'right' ? 'text-right' : 'text-left'
      }`}
    >
      <p className="text-xs font-mono tabular-nums text-[#D4A853]">
        {isLatest ? `Автопост сайта · Победа #${winNumber}` : `Автопост сайта · #${winNumber}`}
      </p>
      <p className="font-display text-xl text-[#F5F3EE] leading-snug">{formattedDate}</p>
      <div
        className={`flex items-center gap-2 text-xs text-[#9A968E] ${
          align === 'right' ? 'justify-end' : 'justify-start'
        }`}
      >
        <span className="font-mono tabular-nums">{formattedTime}</span>
        <span aria-hidden="true">·</span>
        <Link
          to={`/auction/${auctionId}`}
          className="truncate max-w-[175px] hover:text-[#D4A853] transition-colors"
        >
          {auctionName}
        </Link>
      </div>
    </div>
  );
}

interface CardSurfaceProps {
  cardRef: React.RefObject<HTMLElement | null>;
  entry: TimelineWinnerEntry;
  year: string | null;
  probabilityPct: number;
  isReturning: boolean;
  prefersReducedMotion: boolean;
  onMouseMove: (e: React.MouseEvent<HTMLElement>) => void;
  onReturnToLots: (titleId: number, category: TitleCategory) => void;
  onSelectDetail: (entry: TimelineWinnerEntry) => void;
}

function CardSurface({
  cardRef,
  entry,
  year,
  probabilityPct,
  isReturning,
  prefersReducedMotion,
  onMouseMove,
  onReturnToLots,
  onSelectDetail,
}: CardSurfaceProps) {
  const { winner, winNumber, formattedDate, formattedTime, isLatest } = entry;

  return (
    <article
      ref={cardRef}
      onMouseMove={onMouseMove}
      onClick={() => onSelectDetail(entry)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectDetail(entry);
        }
      }}
      className={`winner-timeline-card overflow-hidden rounded-xl border bg-[#141419]/30 backdrop-blur-md transition-all duration-300 cursor-pointer group-hover/item:-translate-y-0.5 ${
        isLatest
          ? 'border-[#D4A853]/45 shadow-[0_14px_40px_rgba(0,0,0,0.45),0_0_28px_rgba(212,168,83,0.08)] hover:bg-[#141419]/40 hover:border-[#D4A853]/75'
          : 'border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.38)] hover:bg-[#141419]/40 hover:border-[#D4A853]/50'
      }`}
    >
      {/* Subtle atmospheric cinema backdrop inside the card when available */}
      {winner.title.backdrop_url && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <img
            src={winner.title.backdrop_url}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-[0.13] group-hover/item:opacity-[0.2] group-hover/item:scale-[1.03] transition-all duration-700 ease-out"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#141419]/55 via-[#141419]/35 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#141419]/55 via-transparent to-[#141419]/25" />
        </div>
      )}

      <div className="relative z-10 p-4 sm:p-5 space-y-4">
        {/* Mobile/Tablet inline archival timestamp line */}
        <div className="flex lg:hidden items-center justify-between gap-2 text-xs text-[#9A968E] pb-2.5 border-b border-white/[0.06]">
          <span className="font-mono tabular-nums text-[#D4A853] font-medium">
            {formattedDate} · {formattedTime}
          </span>
          <span className="font-mono tabular-nums text-[#9A968E]">
            {isLatest ? `Последний · #${winNumber}` : `#${winNumber}`}
          </span>
        </div>

        {/* Main poster + editorial content */}
        <div className="flex gap-4">
          <div className="w-20 sm:w-24 aspect-[2/3] rounded-lg overflow-hidden bg-[#0B0B0E] border border-white/[0.08] group-hover/item:border-[#D4A853]/40 transition-colors shrink-0 shadow-lg">
            <div className="w-full h-full transition-transform duration-500 ease-out group-hover/item:scale-[1.05]">
              <PosterImage
                src={winner.title.poster_url}
                alt={winner.title.name}
                isGame={isGameEntry(winner.category, winner.title)}
                isReading={isReadingEntry(winner.category, winner.title)}
                compact
              />
            </div>
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
            <div>
              {/* Clean unboxed metadata strip (zero-pill discipline) */}
              <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 sm:flex sm:items-start sm:justify-between sm:gap-2">
                <div className="contents sm:flex sm:flex-1 sm:min-w-0 sm:flex-wrap sm:items-center sm:gap-x-1.5 sm:gap-y-0.5 text-xs text-[#9A968E]">
                  <span className="col-span-2 sm:col-auto text-xs font-medium text-[#D4A853] leading-tight">
                    {CATEGORY_LABELS[winner.category]}
                  </span>
                  <div className="col-start-1 row-start-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#9A968E] min-w-0 sm:contents">
                    {year && (
                      <>
                        <span aria-hidden="true" className="hidden sm:inline text-[#68655F]">
                          ·
                        </span>
                        <span className="font-mono tabular-nums whitespace-nowrap">{year}</span>
                      </>
                    )}
                    {winner.title.tmdb_rating !== null && (
                      <>
                        <span aria-hidden="true" className="hidden sm:inline text-[#68655F]">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-[#D4A853] whitespace-nowrap">
                          ★{winner.title.tmdb_rating.toFixed(1)}
                        </span>
                      </>
                    )}
                    {winner.title_win_count > 1 && (
                      <>
                        <span aria-hidden="true" className="hidden sm:inline text-[#68655F]">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-[#86EFAC] font-medium whitespace-nowrap">
                          Побед: {winner.title_win_count}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  className="col-start-2 row-start-2 justify-self-end shrink-0 sm:col-auto sm:row-auto"
                >
                  <WatchRezkaButton
                    titleName={winner.title.name}
                    category={winner.category}
                    title={winner.title}
                    compact
                  />
                </div>
              </div>

              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] group-hover/item:text-[#E5BC6B] transition-colors leading-snug">
                {winner.title.name}
              </h2>

              {winner.title.original_name && winner.title.original_name !== winner.title.name && (
                <p className="text-xs text-[#68655F] truncate mt-0.5">
                  {winner.title.original_name}
                </p>
              )}

              {isGameEntry(winner.category, winner.title) &&
                (winner.title.platforms?.length ?? 0) > 0 && (
                  <p className="text-xs text-[#9A968E] truncate mt-1">
                    {winner.title.platforms!.slice(0, 4).join(' · ')}
                  </p>
                )}

              {isReadingEntry(winner.category, winner.title) &&
                (winner.title.publisher || winner.title.total_issues != null) && (
                  <p className="text-xs text-[#9A968E] truncate mt-1">
                    {[
                      winner.title.publisher,
                      winner.title.total_issues != null
                        ? `${winner.title.total_issues} вып.`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}

              {winner.title.overview && (
                <p className="mt-2 text-xs text-[#9A968E] line-clamp-2 leading-relaxed">
                  {winner.title.overview}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Winning Odds Micro-Gauge */}
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums">
            <span className="text-[#9A968E] inline-flex flex-wrap items-center gap-1.5">
              <span>
                {winner.auction_type === 'elimination' ? 'На старте аукциона' : 'Шанс на колесе'}
              </span>
              {winner.auction_type === 'elimination' && winner.initial_lots_count > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#FCA5A5]">
                    <Flame className="w-3 h-3 shrink-0" />
                    {winner.initial_lots_count} лотов · {winner.rounds_count} р.
                  </span>
                </>
              )}
              {winner.coins_total > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#D4A853]">
                    <Coins className="w-3 h-3 shrink-0" />
                    {winner.coins_total.toLocaleString('ru-RU')}
                  </span>
                </>
              )}
            </span>
            <span className="text-[#D4A853] font-semibold">
              {winner.effective_weight}/{winner.total_weight} ({probabilityPct.toFixed(1)}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <motion.div
              initial={prefersReducedMotion ? { scaleX: 1 } : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.75, delay: 0.12, ease: EASE_OUT_EXPO }}
              style={{ transformOrigin: 'left center' }}
              className="flex h-full w-full"
            >
              <div
                style={{
                  width: `${probabilityPct >= 100 ? 100 : Math.max(probabilityPct, 2)}%`,
                }}
                className="h-full shrink-0 bg-gradient-to-r from-[#16A34A] via-[#22C55E] to-[#4ADE80]"
              />
              {probabilityPct < 100 && (
                <div className="h-full flex-1 bg-gradient-to-r from-[#C89B3C]/85 via-[#E5BC6B]/85 to-[#D4A853]/75" />
              )}
            </motion.div>
          </div>
        </div>

        {/* Footer Actions: Auction Link + Return to Lots */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5 text-xs"
        >
          <Link
            to={`/auction/${winner.auction_id}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A968E] hover:text-[#D4A853] transition-colors min-w-0 max-w-[60%]"
          >
            <span className="truncate">{winner.auction_name}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </Link>

          {winner.is_currently_in_lots ? (
            <Link
              to="/catalog"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#22C55E]/35 bg-[#22C55E]/10 text-xs font-medium text-[#86EFAC] hover:bg-[#22C55E]/15 transition-colors whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>В лотах</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </Link>
          ) : (
            <button
              type="button"
              disabled={isReturning}
              onClick={() => onReturnToLots(winner.title.id, winner.category)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853] hover:text-[#0B0B0E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{isReturning ? 'Возвращаем...' : 'Вернуть в лоты'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
