import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Shield, Swords } from 'lucide-react';
import type { SkirmishUnit } from '../../idleRpg/skirmishEngine';

interface SkirmishDieFaceProps {
  side: 'player' | 'enemy';
  value: number;
  size?: number;
  isRolling?: boolean;
  isSettled?: boolean;
  isWinner?: boolean;
  className?: string;
}

/**
 * Distinct die visual language:
 * - Player squad: ornate emerald-teal icosahedron D20 with metallic gold bevels & wireframe edges.
 * - Enemy squad: jagged obsidian-crimson spiked rune D20 with glowing ember cracks & sharp notches.
 */
export function SkirmishDieFace({
  side,
  value,
  size = 56,
  isRolling = false,
  isSettled = false,
  isWinner = false,
  className = '',
}: SkirmishDieFaceProps) {
  const animClass = isRolling
    ? side === 'player'
      ? 'skirmish-die-roll-player'
      : 'skirmish-die-roll-enemy'
    : isSettled
      ? 'skirmish-die-settle'
      : '';

  if (side === 'player') {
    return (
      <div
        className={`relative inline-flex items-center justify-center shrink-0 select-none ${animClass} ${className}`}
        style={{ width: size, height: size }}
      >
        <svg
          viewBox="0 0 64 64"
          className="w-full h-full overflow-visible"
          style={{
            filter: isWinner
              ? 'drop-shadow(0 0 12px rgba(251, 191, 36, 0.85)) drop-shadow(0 4px 8px rgba(6, 78, 59, 0.45))'
              : 'drop-shadow(0 4px 8px rgba(6, 78, 59, 0.35))',
          }}
        >
          <defs>
            <linearGradient id="sk-player-die-body" x1="12%" y1="6%" x2="88%" y2="94%">
              <stop offset="0%" stopColor="#10B981" />
              <stop offset="48%" stopColor="#0F766E" />
              <stop offset="100%" stopColor="#064E3B" />
            </linearGradient>
            <linearGradient id="sk-player-die-facet" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#047857" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id="sk-player-die-gold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          {/* Classic smooth hexagonal icosahedron D20 silhouette */}
          <polygon
            points="32,3 57,17 57,47 32,61 7,47 7,17"
            fill="url(#sk-player-die-body)"
            stroke="url(#sk-player-die-gold)"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Upper jewel highlight facet */}
          <polygon points="32,3 57,17 32,16 7,17" fill="url(#sk-player-die-facet)" />
          {/* Inner icosahedron triangular wireframe */}
          <polygon
            points="32,15 51,44 13,44"
            fill="rgba(2, 44, 34, 0.25)"
            stroke="#FCD34D"
            strokeOpacity="0.82"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <g stroke="#FBBF24" strokeOpacity="0.58" strokeWidth="1.2" strokeLinecap="round">
            <line x1="32" y1="3" x2="32" y2="15" />
            <line x1="7" y1="17" x2="32" y2="15" />
            <line x1="57" y1="17" x2="32" y2="15" />
            <line x1="7" y1="17" x2="13" y2="44" />
            <line x1="57" y1="17" x2="51" y2="44" />
            <line x1="7" y1="47" x2="13" y2="44" />
            <line x1="57" y1="47" x2="51" y2="44" />
            <line x1="32" y1="61" x2="13" y2="44" />
            <line x1="32" y1="61" x2="51" y2="44" />
          </g>
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center font-mono font-black tabular-nums text-amber-50 pt-[5px]"
          style={{
            fontSize: Math.max(10, Math.round(size * 0.31)),
            textShadow: '0 1px 4px rgba(2, 44, 34, 0.95)',
          }}
        >
          {value}
        </span>
      </div>
    );
  }

  // ENEMY: Jagged obsidian-crimson spiked rune D20
  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${animClass} ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full overflow-visible"
        style={{
          filter: isWinner
            ? 'drop-shadow(0 0 12px rgba(239, 68, 68, 0.9)) drop-shadow(0 4px 8px rgba(69, 10, 10, 0.65))'
            : 'drop-shadow(0 4px 8px rgba(24, 24, 27, 0.5))',
        }}
      >
        <defs>
          <linearGradient id="sk-enemy-die-body" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3F0A12" />
            <stop offset="52%" stopColor="#18181B" />
            <stop offset="100%" stopColor="#450A0A" />
          </linearGradient>
          <radialGradient id="sk-enemy-die-core" cx="50%" cy="50%" r="48%">
            <stop offset="0%" stopColor="#DC2626" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#18181B" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Spiked jagged shard silhouette */}
        <polygon
          points="32,2 40,14 58,10 52,27 62,38 48,46 47,60 32,53 17,60 16,46 2,38 12,27 6,10 24,14"
          fill="url(#sk-enemy-die-body)"
          stroke="#EF4444"
          strokeWidth="2.4"
          strokeLinejoin="miter"
        />
        <circle cx="32" cy="33" r="18" fill="url(#sk-enemy-die-core)" />
        {/* Sharp crimson diamond rune center */}
        <polygon
          points="32,14 48,33 32,50 16,33"
          fill="rgba(69, 10, 10, 0.65)"
          stroke="#F87171"
          strokeWidth="1.4"
          strokeLinejoin="miter"
        />
        <g stroke="#DC2626" strokeOpacity="0.72" strokeWidth="1.15" strokeLinecap="round">
          <line x1="32" y1="2" x2="32" y2="14" />
          <line x1="6" y1="10" x2="16" y2="33" />
          <line x1="58" y1="10" x2="48" y2="33" />
          <line x1="17" y1="60" x2="32" y2="50" />
          <line x1="47" y1="60" x2="32" y2="50" />
        </g>
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center font-mono font-black tabular-nums text-rose-50 pt-[1px]"
        style={{
          fontSize: Math.max(10, Math.round(size * 0.29)),
          textShadow: '0 0 6px rgba(239, 68, 68, 0.95), 0 1px 2px #09090B',
        }}
      >
        {value}
      </span>
    </div>
  );
}

/**
 * Compact die badge used in the top-right vertical turn-order rail.
 */
export function SkirmishDieBadge({
  side,
  value,
  size = 20,
}: {
  side: 'player' | 'enemy';
  value: number;
  size?: number;
}) {
  return <SkirmishDieFace side={side} value={value} size={size} />;
}

interface SkirmishInitiativeDiceModalProps {
  roundNumber: number;
  maxRounds: number;
  units: readonly SkirmishUnit[];
  turnOrderUids: readonly string[];
  onContinue: () => void;
}

type DiceStage = 'rolling' | 'settled' | 'compare';

export function SkirmishInitiativeDiceModal({
  roundNumber,
  maxRounds,
  units,
  turnOrderUids,
  onContinue,
}: SkirmishInitiativeDiceModalProps) {
  const livingUnits = useMemo(() => units.filter((u) => u.hp > 0), [units]);
  const playerSquad = useMemo(() => livingUnits.filter((u) => u.side === 'player'), [livingUnits]);
  const enemySquad = useMemo(() => livingUnits.filter((u) => u.side === 'enemy'), [livingUnits]);

  const bestPlayer = useMemo(() => {
    if (playerSquad.length === 0) return null;
    return [...playerSquad].sort((a, b) => b.initiativeTotal - a.initiativeTotal)[0];
  }, [playerSquad]);

  const bestEnemy = useMemo(() => {
    if (enemySquad.length === 0) return null;
    return [...enemySquad].sort((a, b) => b.initiativeTotal - a.initiativeTotal)[0];
  }, [enemySquad]);

  const orderedUnits = useMemo(() => {
    return turnOrderUids
      .map((uid) => livingUnits.find((u) => u.uid === uid))
      .filter((u): u is SkirmishUnit => Boolean(u));
  }, [livingUnits, turnOrderUids]);

  const firstUnit = orderedUnits[0] ?? null;

  const [stage, setStage] = useState<DiceStage>('rolling');
  const [displayRolls, setDisplayRolls] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const u of livingUnits) {
      initial[u.uid] = 1 + Math.floor(Math.random() * 20);
    }
    return initial;
  });

  const onContinueRef = useRef(onContinue);
  onContinueRef.current = onContinue;

  useEffect(() => {
    setStage('rolling');

    const rollInterval = window.setInterval(() => {
      setDisplayRolls(() => {
        const next: Record<string, number> = {};
        for (const u of livingUnits) {
          next[u.uid] = 1 + Math.floor(Math.random() * 20);
        }
        return next;
      });
    }, 68);

    const settleTimer = window.setTimeout(() => {
      window.clearInterval(rollInterval);
      const exact: Record<string, number> = {};
      for (const u of livingUnits) {
        exact[u.uid] = u.initiativeRoll;
      }
      setDisplayRolls(exact);
      setStage('settled');
    }, 920);

    const compareTimer = window.setTimeout(() => {
      setStage('compare');
    }, 1520);

    const finishTimer = window.setTimeout(() => {
      onContinueRef.current();
    }, 3600);

    return () => {
      window.clearInterval(rollInterval);
      window.clearTimeout(settleTimer);
      window.clearTimeout(compareTimer);
      window.clearTimeout(finishTimer);
    };
  }, [livingUnits, roundNumber]);

  const playerWinsLead = firstUnit?.side === 'player';
  const showCompare = stage === 'compare';

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-white/75 backdrop-blur-[2px] p-4"
      onClick={() => {
        if (stage !== 'rolling') onContinue();
      }}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border-2 border-slate-900 bg-slate-950/96 text-white p-5 sm:p-6 shadow-[0_24px_64px_rgba(15,23,42,0.42)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400">
              Раунд {roundNumber} из {maxRounds}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
              {stage === 'rolling'
                ? 'Бросок кубиков инициативы...'
                : stage === 'settled'
                  ? 'Значения выпали!'
                  : 'Сравнение инициативы'}
            </h2>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 ring-1 ring-amber-300" />
              <span>Изумрудный d20 · Отряд</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rotate-45 bg-rose-600 ring-1 ring-red-300" />
              <span>Шипастый d20 · Враги</span>
            </span>
          </div>
        </div>

        {/* Squad Dice Lanes */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
          {/* Player Squad Lane */}
          <div className="rounded-xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/70 to-slate-900 p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                <span>Ваш отряд</span>
              </span>
              {stage !== 'rolling' && bestPlayer && (
                <span className="font-mono text-amber-200 tabular-nums">
                  Макс: {bestPlayer.initiativeTotal}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 py-1">
              {playerSquad.map((unit) => {
                const isBest = stage !== 'rolling' && bestPlayer?.uid === unit.uid;
                const dieVal = displayRolls[unit.uid] ?? unit.initiativeRoll;
                return (
                  <div key={`die-p-${unit.uid}`} className="flex flex-col items-center gap-1 min-w-[68px]">
                    <SkirmishDieFace
                      side="player"
                      value={dieVal}
                      size={56}
                      isRolling={stage === 'rolling'}
                      isSettled={stage !== 'rolling'}
                      isWinner={isBest && playerWinsLead && showCompare}
                    />
                    <span className="text-[11px] font-semibold text-emerald-100 truncate max-w-[78px]">
                      {unit.name}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-emerald-300/90 min-h-[14px]">
                      {stage === 'rolling'
                        ? 'бросок...'
                        : `${unit.initiativeRoll} + ${unit.initiativeBonus} = ${unit.initiativeTotal}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center VS Comparison Divider */}
          <div className="flex sm:flex-col items-center justify-center gap-1.5 py-1">
            <div className="hidden sm:block w-px flex-1 bg-slate-800" />
            <div
              className={`px-2.5 py-1 rounded-lg border font-mono text-xs font-black tracking-widest transition-colors ${
                showCompare
                  ? playerWinsLead
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-rose-400 bg-rose-500/20 text-rose-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              VS
            </div>
            <div className="hidden sm:block w-px flex-1 bg-slate-800" />
          </div>

          {/* Enemy Squad Lane */}
          <div className="rounded-xl border border-rose-500/35 bg-gradient-to-bl from-rose-950/75 to-slate-900 p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-rose-300">
              <span className="inline-flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5" />
                <span>Враги</span>
              </span>
              {stage !== 'rolling' && bestEnemy && (
                <span className="font-mono text-rose-200 tabular-nums">
                  Макс: {bestEnemy.initiativeTotal}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 py-1">
              {enemySquad.map((unit) => {
                const isBest = stage !== 'rolling' && bestEnemy?.uid === unit.uid;
                const dieVal = displayRolls[unit.uid] ?? unit.initiativeRoll;
                return (
                  <div key={`die-e-${unit.uid}`} className="flex flex-col items-center gap-1 min-w-[68px]">
                    <SkirmishDieFace
                      side="enemy"
                      value={dieVal}
                      size={56}
                      isRolling={stage === 'rolling'}
                      isSettled={stage !== 'rolling'}
                      isWinner={isBest && !playerWinsLead && showCompare}
                    />
                    <span className="text-[11px] font-semibold text-rose-100 truncate max-w-[78px]">
                      {unit.name}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-rose-300/90 min-h-[14px]">
                      {stage === 'rolling'
                        ? 'бросок...'
                        : `${unit.initiativeRoll} + ${unit.initiativeBonus} = ${unit.initiativeTotal}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Head-to-head result + Turn order comparison strip */}
        <div className="mt-4 min-h-[82px] flex flex-col justify-between gap-2.5">
          {showCompare && firstUnit ? (
            <div
              className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold ${
                playerWinsLead
                  ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-200'
                  : 'border-rose-500/45 bg-rose-950/60 text-rose-200'
              }`}
            >
              <span>
                Первым ходит:{' '}
                <strong className="text-white">{firstUnit.name}</strong> ({firstUnit.initiativeTotal}{' '}
                иниц.)
              </span>
              {bestPlayer && bestEnemy && (
                <span className="font-mono text-xs tabular-nums text-slate-200">
                  {bestPlayer.initiativeTotal}{' '}
                  {bestPlayer.initiativeTotal > bestEnemy.initiativeTotal
                    ? '>'
                    : bestPlayer.initiativeTotal < bestEnemy.initiativeTotal
                      ? '<'
                      : '='}{' '}
                  {bestEnemy.initiativeTotal}
                </span>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-400 text-center">
              Суммируем грань d20 и бонус ловкости каждого бойца...
            </div>
          )}

          {/* Ranked Turn Order Strip */}
          {stage !== 'rolling' && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {orderedUnits.map((unit, idx) => (
                <div
                  key={`ord-${unit.uid}`}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium ${
                    unit.side === 'player'
                      ? 'border-emerald-500/35 bg-emerald-950/50 text-emerald-100'
                      : 'border-rose-500/35 bg-rose-950/50 text-rose-100'
                  }`}
                >
                  <span className="font-mono text-[10px] text-slate-400">#{idx + 1}</span>
                  <SkirmishDieBadge side={unit.side} value={unit.initiativeRoll} size={18} />
                  <span className="max-w-[92px] truncate">{unit.name}</span>
                  <span className="font-mono text-[10px] font-bold tabular-nums text-white">
                    {unit.initiativeTotal}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Optional fast-forward button once dice settle */}
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={stage === 'rolling'}
            onClick={onContinue}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              stage === 'rolling'
                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
            }`}
          >
            <span>В бой</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
