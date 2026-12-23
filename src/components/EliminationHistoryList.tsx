import { Flame, Trophy } from 'lucide-react';
import { CATEGORY_LABELS, type EliminationHistoryEntryDTO } from '../types';

interface EliminationHistoryListProps {
  entries: EliminationHistoryEntryDTO[];
  winnerName?: string;
  winnerWeight?: number;
  winnerInitialProbability?: number | null;
  compact?: boolean;
}

export function EliminationHistoryList({
  entries,
  winnerName,
  winnerWeight,
  winnerInitialProbability,
  compact = false,
}: EliminationHistoryListProps) {
  if (entries.length === 0) {
    return null;
  }

  return (
    <ol className={compact ? 'space-y-1.5 text-xs' : 'space-y-2 text-xs'}>
      {entries.map((entry) => (
        <li
          key={`${entry.round_number}-${entry.lot_id}`}
          className={`rounded-lg bg-[#0B0B0E]/70 border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 ${
            compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
          }`}
        >
          <div className="min-w-0 flex items-center gap-2 flex-1">
            <span className="font-mono tabular-nums text-[11px] text-[#F87171] shrink-0 inline-flex items-center gap-1">
              <Flame className="w-3 h-3 shrink-0" />
              <span>#{entry.round_number}</span>
            </span>
            <span className="text-[#F5F3EE] font-medium truncate" title={entry.title_name}>
              {entry.title_name}
            </span>
            <span className="hidden sm:inline text-[11px] text-[#68655F] shrink-0">
              {CATEGORY_LABELS[entry.category]}
            </span>
          </div>

          <div className="flex items-center gap-2.5 font-mono tabular-nums text-[11px] shrink-0">
            <span className="text-[#9A968E]" title="Эффективный вес лота на старте аукциона">
              вес {entry.effective_weight}
              {entry.initial_probability !== null && (
                <span className="text-[#D4A853]/90">
                  {' '}
                  ({(entry.initial_probability * 100).toFixed(1)}%)
                </span>
              )}
            </span>
            {entry.elimination_probability !== null && (
              <span
                className="text-[#FCA5A5]"
                title="Шанс выбывания этого лота в данном раунде"
              >
                выб. {(entry.elimination_probability * 100).toFixed(1)}%
              </span>
            )}
          </div>
        </li>
      ))}

      {winnerName && (
        <li
          className={`rounded-lg bg-[#D4A853]/12 border border-[#D4A853]/35 flex flex-wrap items-center justify-between gap-2 ${
            compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
          }`}
        >
          <div className="min-w-0 flex items-center gap-2 flex-1">
            <span className="font-mono text-[11px] text-[#D4A853] font-semibold shrink-0 inline-flex items-center gap-1">
              <Trophy className="w-3 h-3 shrink-0" />
              <span>Победитель</span>
            </span>
            <span className="text-[#F5F3EE] font-semibold truncate" title={winnerName}>
              {winnerName}
            </span>
          </div>

          {(winnerWeight !== undefined || winnerInitialProbability != null) && (
            <span className="font-mono tabular-nums text-[11px] text-[#D4A853] font-semibold shrink-0">
              {winnerWeight !== undefined ? `вес ${winnerWeight}` : ''}
              {winnerInitialProbability != null
                ? `${winnerWeight !== undefined ? ' ' : ''}(${(winnerInitialProbability * 100).toFixed(1)}% на старте)`
                : ''}
            </span>
          )}
        </li>
      )}
    </ol>
  );
}
