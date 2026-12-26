import React, { useEffect, useRef } from 'react';
import { ArrowLeft, BatteryCharging, Swords } from 'lucide-react';
import type { BattleArenaDefinition } from '../../../idleRpg/battleArenas';
import type {
  EnemyDefinition,
  IdleRpgStateDTO,
  RpgActiveCombatDTO,
  RpgCompanionDTO,
} from '../../../types';
import {
  BattleVfxOverlay,
  type BattleVfxEvent,
  type FloatingCombatText,
  type SpriteCombatPose,
} from '../BattleVfxOverlay';
import { PixelEnemySprite, PixelHeroSprite, PixelNpcSprite } from '../PixelSprites';

export type ArenaTransitionPhase = 'idle' | 'entering' | 'entered' | 'exiting' | 'exited';

export type TickProgressSubscriber = (listener: (pct: number) => void) => () => void;

export const IdleTickProgressFill = React.memo(function IdleTickProgressFill({
  subscribe,
  className,
}: {
  subscribe: TickProgressSubscriber;
  className: string;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    return subscribe((pct) => {
      if (barRef.current) {
        barRef.current.style.width = `${pct}%`;
      }
    });
  }, [subscribe]);
  return <div ref={barRef} className={className} style={{ width: '0%' }} />;
});

export interface BattleArenaOverlayProps {
  inBattleArena: boolean;
  activeBattleArena: BattleArenaDefinition | null;
  arenaTransition: ArenaTransitionPhase;
  isBusy: boolean;
  hero: IdleRpgStateDTO['hero'];
  heroDisplayName: string;
  hpPercent: number;
  companions: RpgCompanionDTO[];
  activeCombat: RpgActiveCombatDTO | null;
  stageEnemy: EnemyDefinition | null;
  subscribeTickProgress: TickProgressSubscriber;
  heroCombatPose: { pose: SpriteCombatPose; key: number };
  enemyCombatPose: { pose: SpriteCombatPose; key: number };
  heroPoseRef: React.RefObject<HTMLDivElement | null>;
  enemyPoseRef: React.RefObject<HTMLDivElement | null>;
  battleVfxEvents: BattleVfxEvent[];
  floatingCombatTexts: FloatingCombatText[];
  onLeaveBattleArena: () => void;
}

export function BattleArenaOverlay({
  inBattleArena,
  activeBattleArena,
  arenaTransition,
  isBusy,
  hero,
  heroDisplayName,
  hpPercent,
  companions,
  activeCombat,
  stageEnemy,
  subscribeTickProgress,
  heroCombatPose,
  enemyCombatPose,
  heroPoseRef,
  enemyPoseRef,
  battleVfxEvents,
  floatingCombatTexts,
  onLeaveBattleArena,
}: BattleArenaOverlayProps) {
  return (
    <>
      {/* DEDICATED FLAT BATTLE ARENA LAYER (Top 15% HUD / Clean Flat 70% Middle Battleground / Bottom 15% Frame) */}
      {inBattleArena && activeBattleArena && (
        <div
          aria-label={`Боевая арена: ${activeBattleArena.name}`}
          className="absolute inset-0 z-[32] overflow-hidden bg-[#090A0E]"
        >
          {/* Full-Bleed Pixel-Art Flat Battle Arena Backdrop */}
          <div
            className={`absolute inset-0 ${
              arenaTransition === 'entered'
                ? 'arena-backdrop-enter'
                : arenaTransition === 'exiting'
                  ? 'arena-backdrop-exit'
                  : ''
            }`}
          >
            <img
              src={activeBattleArena.backdropUrl}
              alt={activeBattleArena.name}
              referrerPolicy="no-referrer"
              draggable={false}
              className="w-full h-full object-cover object-center select-none"
              style={{
                imageRendering: 'pixelated',
                filter: activeBattleArena.imageFilter,
              }}
            />
            {activeBattleArena.ambientOverlayCss && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ background: activeBattleArena.ambientOverlayCss }}
              />
            )}
          </div>

          {/* TOP 15% ARENA BAR: Exit Button, Arena Title & Combat Round / Next-Turn Progress */}
          <div className="absolute top-0 inset-x-0 h-[15%] z-20 flex items-center justify-between gap-2 px-3 sm:px-5 bg-gradient-to-b from-[#090A0E]/82 via-[#090A0E]/45 to-transparent">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                disabled={isBusy || arenaTransition !== 'idle'}
                onClick={onLeaveBattleArena}
                title="Выйти с боевой арены обратно на общую локацию (бой остановится)"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#0B0B0E]/90 hover:bg-[#1C1711] border border-[#D4A853]/55 hover:border-[#FBBF24] text-[11px] sm:text-xs font-semibold text-[#F5E0A8] shadow-[0_4px_14px_rgba(0,0,0,0.7)] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
                <span>Завершить рейд</span>
              </button>
              <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B0B0E]/78 border border-white/12 text-[11px] text-[#E5E2DC] truncate">
                <Swords className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                <span className="truncate font-medium">Рейд · {activeBattleArena.name}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hero.is_exhausted ? (
                <div className="px-2.5 py-1 rounded-lg bg-[#1F170E]/92 border border-[#F59E0B]/55 text-[11px] text-[#FDE68A] flex items-center gap-1.5">
                  <BatteryCharging className="w-3.5 h-3.5 text-[#FBBF24]" />
                  <span>Усталость 100%</span>
                </div>
              ) : (
                <>
                  <div className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B0B0E]/84 border border-[#FB923C]/45 text-[11px] text-[#FDBA74] font-mono tabular-nums">
                    <span>
                      {activeCombat
                        ? `Раунд ${activeCombat.round}/8 · Побед: ${hero.battles_won}`
                        : `Побед: ${hero.battles_won}`}
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#0B0B0E]/84 border border-[#FB923C]/40">
                    <span className="text-[10px] sm:text-[11px] font-medium text-[#E5E0D6] whitespace-nowrap">
                      Ход
                    </span>
                    <div className="w-16 sm:w-28 h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <IdleTickProgressFill
                        subscribe={subscribeTickProgress}
                        className="h-full transition-[width] duration-200 bg-gradient-to-r from-[#F97316] via-[#FB923C] to-[#FDE047]"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* MIDDLE 70% FLAT CLEAN BATTLEGROUND: ONLY HERO PARTY (LEFT) & ENEMY (RIGHT) */}
          <div className="absolute top-[15%] inset-x-0 h-[70%] z-10 pointer-events-none">
            {/* LEFT FLANK: PLAYER HERO & COMPANIONS */}
            <div
              className={`absolute inset-0 ${
                arenaTransition === 'entered'
                  ? 'arena-party-enter'
                  : arenaTransition === 'exiting'
                    ? 'arena-party-exit'
                    : ''
              }`}
            >
              {/* Companions positioned cleanly behind/flanking the hero inside the middle 70% */}
              {companions.map((comp, idx) => {
                const slotMap =
                  companions.length === 1
                    ? [{ x: 18, y: 66 }]
                    : companions.length === 2
                      ? [
                          { x: 19, y: 48 },
                          { x: 19, y: 84 },
                        ]
                      : [
                          { x: 18, y: 42 },
                          { x: 13, y: 66 },
                          { x: 20, y: 90 },
                        ];
                const slot = slotMap[idx % slotMap.length];
                const compHpPct = Math.max(
                  0,
                  Math.min(100, Math.round((comp.hp / Math.max(1, comp.max_hp)) * 100))
                );
                const lastAction = activeCombat?.last_companion_actions?.find(
                  (a) => a.npc_id === comp.npc_id
                );
                const isDown = comp.hp <= 0;
                return (
                  <div
                    key={`arena-comp-${comp.npc_id}`}
                    style={{
                      left: `${slot.x}%`,
                      top: `${slot.y}%`,
                      zIndex: 10 + Math.round(slot.y),
                      transform: 'translate(-50%, -100%)',
                    }}
                    className="absolute flex flex-col items-center gap-0.5 select-none"
                  >
                    <div className="px-2 py-0.5 rounded bg-[#0B0B0E]/88 border border-[#38BDF8]/55 text-[10px] font-medium text-[#E0F2FE] whitespace-nowrap flex items-center gap-1">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: comp.class_info.accentHex }}
                      />
                      <span>{comp.name}</span>
                      {lastAction && lastAction.kind !== 'heal' && lastAction.amount > 0 && (
                        <span className="font-mono text-[#FBBF24]">
                          {lastAction.kind === 'crit' ? '★' : '⚔'}
                          {lastAction.amount}
                        </span>
                      )}
                      {lastAction && lastAction.kind === 'heal' && lastAction.amount > 0 && (
                        <span className="font-mono text-[#4ADE80]">+{lastAction.amount}</span>
                      )}
                    </div>
                    <div className="w-16 sm:w-20 h-1.5 rounded-full bg-black/75 border border-white/15 overflow-hidden">
                      <div
                        className={`h-full transition-[width] duration-300 ${
                          isDown ? 'bg-[#6B7280]' : 'bg-[#22C55E]'
                        }`}
                        style={{ width: `${compHpPct}%` }}
                      />
                    </div>
                    <div className={isDown ? 'opacity-55 grayscale-[55%]' : ''}>
                      <PixelNpcSprite
                        spriteKey={comp.sprite_key}
                        name={comp.name}
                        fallbackClassId={comp.class_id}
                        fallbackGender={comp.gender}
                        className="w-20 h-20 sm:w-26 sm:h-26 drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)]"
                      />
                    </div>
                    <div
                      aria-hidden="true"
                      className="w-12 sm:w-16 h-2 rounded-full bg-black/55 blur-[2px] -mt-2"
                    />
                  </div>
                );
              })}

              {/* Player Hero in Front Left Combat Position */}
              <div
                style={{
                  left: '34%',
                  top: '72%',
                  zIndex: 82,
                  transform: 'translate(-50%, -100%)',
                }}
                className="absolute flex flex-col items-center gap-1 select-none"
              >
                <div className="px-2.5 py-0.5 rounded bg-[#0B0B0E]/88 border border-white/25 text-[10px] sm:text-[11px] font-medium text-[#F5F3EE] whitespace-nowrap">
                  {heroDisplayName}
                </div>
                <div className="w-24 sm:w-32 h-1.5 rounded-full bg-black/75 border border-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#EF4444] transition-[width] duration-300"
                    style={{ width: `${hpPercent}%` }}
                  />
                </div>
                {activeCombat && activeCombat.hero_effects.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-1 max-w-[180px]">
                    {activeCombat.hero_effects.map((eff) => (
                      <span
                        key={eff.id}
                        title={`${eff.name}: ${eff.description} (${eff.remaining_ticks} тик.)`}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-medium border whitespace-nowrap ${
                          eff.type === 'buff'
                            ? 'bg-[#0E261A]/90 border-[#22C55E]/55 text-[#4ADE80]'
                            : 'bg-[#2B1216]/90 border-[#EF4444]/55 text-[#FCA5A5]'
                        }`}
                      >
                        {eff.name} ({eff.remaining_ticks})
                      </span>
                    ))}
                  </div>
                )}
                <div
                  ref={heroPoseRef}
                  className={
                    heroCombatPose.pose === 'lunge'
                      ? 'battle-hero-lunge'
                      : heroCombatPose.pose === 'hit'
                        ? 'battle-hit-recoil-left'
                        : heroCombatPose.pose === 'dodge'
                          ? 'battle-hero-dodge'
                          : ''
                  }
                >
                  <PixelHeroSprite
                    classId={hero.class_id}
                    gender={hero.gender}
                    className={`w-26 h-26 sm:w-34 sm:h-34 drop-shadow-[0_8px_14px_rgba(0,0,0,0.85)] ${
                      heroCombatPose.pose === 'idle'
                        ? 'animate-bounce [animation-duration:2.6s]'
                        : ''
                    }`}
                  />
                </div>
                <div
                  aria-hidden="true"
                  className="w-16 sm:w-20 h-2.5 rounded-full bg-black/60 blur-[2px] -mt-2.5"
                />
              </div>
            </div>

            {/* RIGHT FLANK: ACTIVE ENEMY */}
            {stageEnemy && (
              <div
                className={`absolute inset-0 ${
                  arenaTransition === 'entered'
                    ? 'arena-enemy-enter'
                    : arenaTransition === 'exiting'
                      ? 'arena-enemy-exit'
                      : ''
                }`}
              >
                <div
                  style={{
                    left: '70%',
                    top: '72%',
                    zIndex: 82,
                    transform: 'translate(-50%, -100%)',
                  }}
                  className="absolute flex flex-col items-center gap-1 select-none"
                >
                  <div className="px-2.5 py-0.5 rounded bg-[#0B0B0E]/88 border border-[#FB923C]/55 text-[10px] sm:text-[11px] font-medium text-[#FDBA74] whitespace-nowrap">
                    {stageEnemy.name}
                    <span className="mx-1 text-white/25">·</span>
                    <span className="font-mono tabular-nums">Ур. {stageEnemy.level}</span>
                  </div>
                  {activeCombat && (
                    <div className="w-28 sm:w-36 space-y-0.5 bg-[#0B0B0E]/85 px-2 py-0.5 rounded border border-white/10">
                      <div className="flex items-center justify-between text-[9px] font-mono tabular-nums text-[#FDBA74]">
                        <span>HP</span>
                        <span>
                          {activeCombat.enemy_hp}/{activeCombat.enemy_max_hp}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-[#FB923C] transition-[width] duration-300"
                          style={{
                            width: `${Math.max(
                              0,
                              Math.min(
                                100,
                                Math.round(
                                  (activeCombat.enemy_hp /
                                    Math.max(1, activeCombat.enemy_max_hp)) *
                                    100
                                )
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                  {activeCombat && activeCombat.enemy_effects.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-1 max-w-[180px]">
                      {activeCombat.enemy_effects.map((eff) => (
                        <span
                          key={eff.id}
                          title={`${eff.name}: ${eff.description} (${eff.remaining_ticks} тик.)`}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-medium border whitespace-nowrap ${
                            eff.type === 'debuff'
                              ? 'bg-[#0E261A]/90 border-[#22C55E]/55 text-[#4ADE80]'
                              : 'bg-[#2B1216]/90 border-[#FB923C]/55 text-[#FDBA74]'
                          }`}
                        >
                          {eff.name} ({eff.remaining_ticks})
                        </span>
                      ))}
                    </div>
                  )}
                  <div
                    ref={enemyPoseRef}
                    className={
                      enemyCombatPose.pose === 'lunge'
                        ? 'battle-enemy-lunge'
                        : enemyCombatPose.pose === 'hit'
                          ? 'battle-hit-recoil-right'
                          : enemyCombatPose.pose === 'defeat'
                            ? 'battle-enemy-defeat'
                            : ''
                    }
                  >
                    <PixelEnemySprite
                      spriteKey={stageEnemy.spriteKey}
                      name={stageEnemy.name}
                      className={`${
                        stageEnemy.isBoss
                          ? 'w-30 h-30 sm:w-40 sm:h-40'
                          : 'w-26 h-26 sm:w-34 sm:h-34'
                      } drop-shadow-[0_8px_14px_rgba(0,0,0,0.85)] ${
                        enemyCombatPose.pose === 'idle'
                          ? 'animate-pulse [animation-duration:2.4s]'
                          : ''
                      }`}
                    />
                  </div>
                  <div
                    aria-hidden="true"
                    className="w-16 sm:w-22 h-2.5 rounded-full bg-black/60 blur-[2px] -mt-2.5"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Battle VFX & Floating Damage Layer (slashes, claws, jaws bite, thunder, fire) */}
      <BattleVfxOverlay events={battleVfxEvents} floatingTexts={floatingCombatTexts} />

      {/* Arena Forward Entry / Reverse Exit Transition Curtain */}
      {arenaTransition !== 'idle' && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-[48] overflow-hidden flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(32,20,12,0.92)_0%,rgba(8,9,14,0.98)_74%)] ${
            arenaTransition === 'entering' || arenaTransition === 'exiting'
              ? 'arena-curtain-in'
              : 'arena-curtain-out'
          }`}
        >
          {(arenaTransition === 'entering' || arenaTransition === 'exiting') && (
            <>
              <div
                className={`absolute inset-y-0 w-44 bg-gradient-to-r from-transparent via-[#FBBF24]/35 to-transparent blur-md ${
                  arenaTransition === 'entering'
                    ? 'arena-slash-beam'
                    : 'arena-slash-beam-reverse'
                }`}
              />
              <div className="relative z-10 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#D4A853]/55 bg-[#0B0B0E]/90 text-xs sm:text-sm font-semibold text-[#FDE68A] shadow-[0_8px_28px_rgba(0,0,0,0.8)]">
                {arenaTransition === 'entering' ? (
                  <>
                    <Swords className="w-4 h-4 text-[#FB923C]" />
                    <span>Переход на боевую арену…</span>
                  </>
                ) : (
                  <>
                    <ArrowLeft className="w-4 h-4 text-[#D4A853]" />
                    <span>Возврат на общую локацию…</span>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
