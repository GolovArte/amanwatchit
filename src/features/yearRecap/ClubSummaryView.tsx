import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Crown, Lock, Trophy } from 'lucide-react';
import type {
  YearRecapCategory,
  YearRecapClubSummaryDTO,
  YearRecapClubSummaryItemDTO,
} from '../../types';
import {
  YEAR_RECAP_CATEGORY_LABELS,
  YEAR_RECAP_CATEGORY_ORDER,
  YEAR_RECAP_CATEGORY_SHORT_LABELS,
} from '../../types';
import {
  RecapPosterCard,
  getCategoryIcon,
  getMemberAvatarClasses,
  getMemberInitials,
  getMentionsWord,
  getPointsWord,
} from './RecapPosterCard';

interface Props {
  year: number;
  summary: YearRecapClubSummaryDTO | null;
  isRevealed: boolean;
  onSelectMember?: (userId: number, category: YearRecapCategory) => void;
}

type SummaryScope = 'all' | YearRecapCategory;

export function ClubSummaryView({ year, summary, isRevealed, onSelectMember }: Props) {
  const [scope, setScope] = useState<SummaryScope>('all');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const items: YearRecapClubSummaryItemDTO[] = useMemo(() => {
    if (!summary) return [];
    if (scope === 'all') return summary.overall_top;
    return summary.by_category[scope] ?? [];
  }, [summary, scope]);

  if (!isRevealed || !summary) {
    return (
      <div className="rounded-2xl border border-[#D4A853]/25 bg-[#141419]/90 px-6 py-14 text-center max-w-2xl mx-auto">
        <div className="mx-auto w-14 h-14 rounded-full border border-[#D4A853]/40 bg-[#2A141B] text-[#D4A853] flex items-center justify-center mb-5 shadow-[0_0_28px_rgba(212,168,83,0.2)]">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="font-display text-2xl sm:text-3xl text-[#F5F3EE]">
          Сводка клуба запечатана
        </h3>
        <p className="mt-3 text-sm sm:text-base text-[#9A968E] leading-relaxed max-w-lg mx-auto">
          Идёт закрытый сбор итогов {year} года. Как только администратор откроет итоги для всего
          клуба, здесь появятся самые популярные тайтлы года, распределение голосов и общие фавориты.
        </p>
      </div>
    );
  }

  const leadItem = items[0] ?? null;
  const podiumItems = items.slice(1, 3);
  const archiveItems = items.slice(3);

  return (
    <div className="space-y-8">
      {/* Almanac summary metrics strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-white/10 bg-[#141419]/90 px-4 py-3.5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#9A968E]">Участников</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums">
            {summary.participants_count}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#141419]/90 px-4 py-3.5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#9A968E]">
            Отмечено позиций
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums">
            {summary.total_entries_count}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#141419]/90 px-4 py-3.5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#9A968E]">
            Уникальных тайтлов
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums">
            {summary.unique_titles_count}
          </p>
        </div>
        <div className="rounded-xl border border-[#D4A853]/30 bg-[#191612]/90 px-4 py-3.5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#D4A853]">
            Система подсчёта
          </p>
          <p className="mt-1.5 font-mono text-xs text-[#E8E3D9] leading-snug tabular-nums">
            #1 = 5б · #2 = 4б · #3 = 3б · #4 = 2б · #5 = 1б
          </p>
        </div>
      </div>

      {/* Category scope switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={() => {
            setScope('all');
            setExpandedKey(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            scope === 'all'
              ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
              : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Общий топ клуба</span>
        </button>

        {YEAR_RECAP_CATEGORY_ORDER.map((cat) => {
          const count = summary.by_category[cat]?.length ?? 0;
          const active = scope === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setScope(cat);
                setExpandedKey(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#D4A853] text-[#0B0B0E] font-semibold'
                  : 'text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.04]'
              }`}
            >
              {getCategoryIcon(cat, 'w-3.5 h-3.5')}
              <span>{YEAR_RECAP_CATEGORY_SHORT_LABELS[cat]}</span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  active ? 'text-[#0B0B0E]/75' : 'text-[#9A968E]/70'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#141419]/80 px-6 py-12 text-center">
          <p className="font-display text-xl text-[#F5F3EE]">Пока нет данных для сводки</p>
          <p className="mt-1.5 text-sm text-[#9A968E]">
            Как только участники добавят тайтлы в эту категорию за {year} год, рейтинг сформируется
            автоматически.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Tier 1: Lead Story (#1 of Club) */}
          {leadItem && (
            <section className="relative overflow-hidden rounded-2xl border border-[#D4A853]/50 bg-gradient-to-br from-[#1C1613] via-[#141419] to-[#11151B] p-5 sm:p-7 shadow-[0_24px_60px_-24px_rgba(212,168,83,0.3)]">
              <div className="flex flex-col md:flex-row gap-6 items-start">
                <div className="w-36 sm:w-44 shrink-0 mx-auto md:mx-0">
                  <RecapPosterCard
                    title={leadItem.title_name}
                    category={leadItem.category}
                    coverUrl={leadItem.cover_url}
                    releaseYear={leadItem.release_year}
                    className="border-[#D4A853]/45 shadow-2xl"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#D4A853]">
                    <Crown className="w-4 h-4" />
                    <span className="font-mono font-semibold">
                      № 1 · {scope === 'all' ? 'Тайтл года в клубе' : YEAR_RECAP_CATEGORY_LABELS[scope]}
                    </span>
                    <span className="text-white/25">·</span>
                    <span className="text-[#9A968E]">
                      {YEAR_RECAP_CATEGORY_SHORT_LABELS[leadItem.category]}
                    </span>
                    {leadItem.release_year && (
                      <>
                        <span className="text-white/25">·</span>
                        <span className="font-mono text-[#9A968E] tabular-nums">
                          {leadItem.release_year}
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="font-display text-2xl sm:text-4xl font-semibold text-[#F5F3EE] leading-tight">
                    {leadItem.title_name}
                  </h3>

                  <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 border-t border-b border-white/10 py-3">
                    <div>
                      <span className="font-mono text-2xl font-semibold text-[#D4A853] tabular-nums">
                        {leadItem.points}
                      </span>{' '}
                      <span className="text-xs uppercase tracking-wider text-[#9A968E]">
                        {getPointsWord(leadItem.points)}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-lg font-semibold text-[#F5F3EE] tabular-nums">
                        {leadItem.mentions}
                      </span>{' '}
                      <span className="text-xs uppercase tracking-wider text-[#9A968E]">
                        {getMentionsWord(leadItem.mentions)}
                      </span>
                    </div>
                    {leadItem.first_place_count > 0 && (
                      <div className="text-xs uppercase tracking-wider text-[#F5D27B]">
                        1-е место × {leadItem.first_place_count}
                      </div>
                    )}
                  </div>

                  {/* Who picked it */}
                  <div className="space-y-2.5">
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[#9A968E]">
                      Отметили в своём Топ-5
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {leadItem.picks.map((pick) => (
                        <button
                          key={`${leadItem.key}-${pick.user_id}`}
                          type="button"
                          onClick={() => onSelectMember?.(pick.user_id, leadItem.category)}
                          className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#1D1D24]/90 hover:border-[#D4A853]/50 px-2.5 py-1.5 text-xs transition-colors cursor-pointer"
                        >
                          <span
                            className={`w-5 h-5 rounded-full border text-[10px] font-semibold flex items-center justify-center ${getMemberAvatarClasses(
                              pick.username
                            )}`}
                          >
                            {getMemberInitials(pick.username)}
                          </span>
                          <span className="text-[#F5F3EE] font-medium">{pick.username}</span>
                          <span className="font-mono text-[#D4A853] tabular-nums">
                            #{pick.rank}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Tier 2: Featured Podium (#2 and #3) */}
          {podiumItems.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {podiumItems.map((item, idx) => {
                const rankNumber = idx + 2;
                return (
                  <article
                    key={item.key}
                    className="rounded-2xl border border-white/12 bg-[#141419]/92 p-4 sm:p-5 flex gap-4 items-start"
                  >
                    <div className="w-24 sm:w-28 shrink-0">
                      <RecapPosterCard
                        title={item.title_name}
                        category={item.category}
                        coverUrl={item.cover_url}
                        releaseYear={item.release_year}
                        compact
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#D4A853] tabular-nums">
                          № {rankNumber} · {YEAR_RECAP_CATEGORY_SHORT_LABELS[item.category]}
                        </span>
                        <span className="font-mono text-sm font-semibold text-[#F5F3EE] tabular-nums">
                          {item.points} б.
                        </span>
                      </div>
                      <h4 className="font-display text-xl font-semibold text-[#F5F3EE] leading-snug line-clamp-2">
                        {item.title_name}
                      </h4>
                      <p className="text-xs text-[#9A968E]">
                        {item.mentions} {getMentionsWord(item.mentions)}
                        {item.release_year ? ` · ${item.release_year}` : ''}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.picks.map((pick) => (
                          <button
                            key={`${item.key}-${pick.user_id}`}
                            type="button"
                            onClick={() => onSelectMember?.(pick.user_id, item.category)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#1D1D24] hover:border-[#D4A853]/45 px-2 py-1 text-xs text-[#E5E1D8] transition-colors cursor-pointer"
                          >
                            <span>{pick.username}</span>
                            <span className="font-mono text-[#D4A853] tabular-nums">
                              #{pick.rank}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Tier 3: Compact Editorial Archive List (#4+) */}
          {archiveItems.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#141419]/88 divide-y divide-white/[0.08] overflow-hidden">
              {archiveItems.map((item, idx) => {
                const rankNumber = idx + 4;
                const isExpanded = expandedKey === item.key;
                const notes = item.picks.filter((p) => Boolean(p.note));
                return (
                  <div key={item.key} className="px-4 py-3.5 sm:px-5">
                    <div className="flex items-center gap-3.5 sm:gap-4">
                      <span className="font-mono text-sm text-[#9A968E] w-7 shrink-0 tabular-nums">
                        {String(rankNumber).padStart(2, '0')}
                      </span>

                      <div className="w-10 shrink-0">
                        <RecapPosterCard
                          title={item.title_name}
                          category={item.category}
                          coverUrl={item.cover_url}
                          releaseYear={item.release_year}
                          compact
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="font-display text-base sm:text-lg text-[#F5F3EE] truncate">
                          {item.title_name}
                        </p>
                        <p className="text-xs text-[#9A968E] truncate">
                          {YEAR_RECAP_CATEGORY_SHORT_LABELS[item.category]}
                          {item.release_year ? ` · ${item.release_year}` : ''} · {item.mentions}{' '}
                          {getMentionsWord(item.mentions)}
                        </p>
                      </div>

                      <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                        {item.picks.slice(0, 4).map((pick) => (
                          <button
                            key={`${item.key}-${pick.user_id}`}
                            type="button"
                            title={`${pick.username} — ${pick.rank} место`}
                            onClick={() => onSelectMember?.(pick.user_id, item.category)}
                            className={`w-7 h-7 rounded-full border text-[10px] font-semibold flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${getMemberAvatarClasses(
                              pick.username
                            )}`}
                          >
                            {getMemberInitials(pick.username)}
                          </button>
                        ))}
                        {item.picks.length > 4 && (
                          <span className="font-mono text-xs text-[#9A968E] pl-1">
                            +{item.picks.length - 4}
                          </span>
                        )}
                      </div>

                      <div className="text-right shrink-0 min-w-[68px]">
                        <span className="font-mono text-sm font-semibold text-[#D4A853] tabular-nums">
                          {item.points}
                        </span>
                        <span className="text-xs text-[#9A968E] ml-1">б.</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setExpandedKey(isExpanded ? null : item.key)}
                        aria-label="Показать подробности"
                        className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-white/[0.07] pl-10 space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {item.picks.map((pick) => (
                            <button
                              key={`${item.key}-exp-${pick.user_id}`}
                              type="button"
                              onClick={() => onSelectMember?.(pick.user_id, item.category)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#1D1D24] hover:border-[#D4A853]/45 px-2.5 py-1 text-xs text-[#F5F3EE] cursor-pointer"
                            >
                              <span>{pick.username}</span>
                              <span className="font-mono text-[#D4A853] tabular-nums">
                                #{pick.rank}
                              </span>
                            </button>
                          ))}
                        </div>
                        {notes.length > 0 && (
                          <div className="space-y-1.5">
                            {notes.map((pick) => (
                              <p
                                key={`${item.key}-note-${pick.user_id}`}
                                className="text-xs text-[#D6D2C9] italic"
                              >
                                <span className="not-italic font-medium text-[#F5F3EE]">
                                  {pick.username}:
                                </span>{' '}
                                «{pick.note}»
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
