import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Coins,
  Crown,
  Hammer,
  Info,
  Lock,
  Package,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CASTLE_CONSTRUCTION_BLUEPRINTS,
  CASTLE_INITIAL_UNLOCKED_ROOMS_INFO,
  CASTLE_MATERIAL_IDS,
  CASTLE_MATERIAL_META,
  formatCastleCountdown,
  formatCastleDurationLabel,
  getCastleRoomBlueprint,
} from '../../idleRpg/castleConstruction';
import type {
  CastleConstructionStateDTO,
  CastleMaterialId,
  CastleRoomProgressDTO,
} from '../../types/idleRpg';

export type CastleManagementTab = 'construction' | 'inventory';

interface CastleManagementModalProps {
  activeTab: CastleManagementTab;
  onChangeTab: (tab: CastleManagementTab) => void;
  onClose: () => void;
  castleState: CastleConstructionStateDTO;
  heroLevel: number;
  heroGold: number;
  isHeroSleeping: boolean;
  serverClockOffsetMs: number;
  isStartingBuild: boolean;
  onStartBuild: (roomId: string) => void;
  onSyncConstruction: () => void;
  onEnterRoom?: (roomId: string) => void;
}

export function CastleMaterialIcon({
  materialId,
  className = 'w-4 h-4',
}: {
  materialId: CastleMaterialId;
  className?: string;
}) {
  if (materialId === 'wood') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="3" y="6" width="18" height="5" rx="2" fill="#B87333" stroke="#F6C48D" strokeWidth="1.5" />
        <ellipse cx="19" cy="8.5" rx="2" ry="2.5" fill="#F2D0A4" stroke="#8C4F1E" strokeWidth="1.2" />
        <rect x="2" y="13" width="17" height="5" rx="2" fill="#9A5B25" stroke="#EAB880" strokeWidth="1.5" />
        <ellipse cx="17" cy="15.5" rx="2" ry="2.5" fill="#F2D0A4" stroke="#7A4115" strokeWidth="1.2" />
      </svg>
    );
  }
  if (materialId === 'metal') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M5 16L8.5 7.5H15.5L19 16H5Z"
          fill="#64748B"
          stroke="#E2E8F0"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M8.5 7.5L10.5 16M15.5 7.5L13.5 16" stroke="#CBD5E1" strokeWidth="1.1" opacity="0.65" />
        <path d="M4 16H20L19 19H5L4 16Z" fill="#475569" stroke="#CBD5E1" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }
  if (materialId === 'stone') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M4 17L6 9.5L11.5 5.5L18 8L20 16.5L13.5 19.5L4 17Z"
          fill="#78716C"
          stroke="#E7E5E4"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M11.5 5.5L12 13L20 16.5M12 13L4 17" stroke="#D6D3D1" strokeWidth="1.2" opacity="0.7" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 10L8.5 5.5H15.5L20 10L12 19.5L4 10Z"
        fill="#CA8A04"
        stroke="#FEF08A"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M4 10H20M8.5 5.5L12 10L15.5 5.5M12 10V19.5" stroke="#FEF9C3" strokeWidth="1.2" opacity="0.8" />
    </svg>
  );
}

export const CastleManagementModal: React.FC<CastleManagementModalProps> = ({
  activeTab,
  onChangeTab,
  onClose,
  castleState,
  heroLevel,
  heroGold,
  isHeroSleeping,
  serverClockOffsetMs,
  isStartingBuild,
  onStartBuild,
  onSyncConstruction,
  onEnterRoom,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now() + serverClockOffsetMs);
  const syncedBuildEndRef = useRef<number | null>(null);

  useEffect(() => {
    const updateClock = () => setNowMs(Date.now() + serverClockOffsetMs);
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [serverClockOffsetMs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeBuild = castleState.active_build;
  const activeBuildRemainingMs = activeBuild
    ? Math.max(0, activeBuild.completes_at_ms - nowMs)
    : 0;

  useEffect(() => {
    if (!activeBuild) {
      syncedBuildEndRef.current = null;
      return;
    }
    if (
      activeBuildRemainingMs <= 0 &&
      syncedBuildEndRef.current !== activeBuild.completes_at_ms
    ) {
      syncedBuildEndRef.current = activeBuild.completes_at_ms;
      onSyncConstruction();
    }
  }, [activeBuild, activeBuildRemainingMs, onSyncConstruction]);

  const roomProgressMap = new Map<string, CastleRoomProgressDTO>();
  for (const r of castleState.rooms) {
    roomProgressMap.set(r.room_id, r);
  }

  const activeBuildBlueprint = activeBuild ? getCastleRoomBlueprint(activeBuild.room_id) : null;
  const activeBuildProgressPct =
    activeBuild && activeBuild.duration_ms > 0
      ? Math.min(
          100,
          Math.max(
            2,
            ((activeBuild.duration_ms - activeBuildRemainingMs) / activeBuild.duration_ms) * 100
          )
        )
      : 0;

  const builtCount = castleState.built_room_ids.length;
  const totalBuildableCount = CASTLE_CONSTRUCTION_BLUEPRINTS.length;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Управление замком"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-[#D4A853]/45 bg-[#12100E] shadow-[0_24px_80px_rgba(0,0,0,0.88)] overflow-hidden text-[#F5F3EE]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-gradient-to-r from-[#1B1510] via-[#171310] to-[#12100E] border-b border-[#D4A853]/25">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-[#D4A853]/50 bg-[#251C10] flex items-center justify-center shrink-0">
              {activeTab === 'construction' ? (
                <Hammer className="w-5 h-5 text-[#FBBF24]" />
              ) : (
                <Package className="w-5 h-5 text-[#FBBF24]" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#FDE68A] leading-tight">
                {activeTab === 'construction'
                  ? 'Строительство замка'
                  : 'Инвентарь замка — Склад материалов'}
              </h2>
              <p className="text-xs text-[#B5A894] mt-0.5">
                {activeTab === 'construction'
                  ? `Построено комнат: ${builtCount} из ${totalBuildableCount} · управляет горничная Снежок`
                  : 'Запас строительных ресурсов замка для открытия новых комнат'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-white/10 bg-[#0B0A09] p-0.5">
              <button
                type="button"
                onClick={() => onChangeTab('construction')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'construction'
                    ? 'bg-[#D4A853] text-[#0B0B0E]'
                    : 'text-[#C8B99B] hover:text-white'
                }`}
              >
                <Hammer className="w-3.5 h-3.5" />
                <span>Строительство</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('inventory')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'inventory'
                    ? 'bg-[#D4A853] text-[#0B0B0E]'
                    : 'text-[#C8B99B] hover:text-white'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Инвентарь замка</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть окно замка"
              className="w-8 h-8 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.1] text-[#C8B99B] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {activeTab === 'construction' ? (
            <>
              {/* Current Resources & Hero Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                {CASTLE_MATERIAL_IDS.map((matId) => {
                  const meta = CASTLE_MATERIAL_META[matId];
                  const qty = castleState.materials[matId] ?? 0;
                  return (
                    <div
                      key={matId}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${meta.borderClass} ${meta.bgClass}`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <CastleMaterialIcon materialId={matId} className="w-4 h-4 shrink-0" />
                        <span className="text-[11px] font-medium text-[#E5DFD3] truncate">
                          {meta.shortName}
                        </span>
                      </div>
                      <span className={`text-xs font-bold tabular-nums ${meta.textClass}`}>
                        {qty}
                      </span>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#FBBF24]/35 bg-[#231B0B]/85">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Coins className="w-4 h-4 text-[#FBBF24] shrink-0" />
                    <span className="text-[11px] font-medium text-[#E5DFD3] truncate">Золото</span>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-[#FDE68A]">{heroGold}</span>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/12 bg-white/[0.03]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Shield className="w-4 h-4 text-[#93C5FD] shrink-0" />
                    <span className="text-[11px] font-medium text-[#E5DFD3] truncate">Уровень</span>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-[#BFDBFE]">{heroLevel}</span>
                </div>
              </div>

              {/* Active Construction Progress Banner */}
              {activeBuild && activeBuildBlueprint && (
                <div className="rounded-xl border border-[#FBBF24]/50 bg-gradient-to-r from-[#281E0E] via-[#20180D] to-[#17130F] p-3.5 sm:p-4 shadow-[0_8px_28px_rgba(212,168,83,0.14)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <Hammer className="w-4 h-4 text-[#FBBF24] animate-pulse" />
                      <span className="text-xs sm:text-sm font-bold text-[#FDE68A]">
                        Идёт строительство: {activeBuildBlueprint.name}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#FBBF24]/45 bg-[#120E08] text-xs font-bold tabular-nums text-[#FDE68A]">
                      <Clock className="w-3.5 h-3.5 text-[#FBBF24]" />
                      <span>
                        {activeBuildRemainingMs > 0
                          ? formatCastleCountdown(activeBuildRemainingMs)
                          : 'Завершение…'}
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-black/55 overflow-hidden border border-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-[#D4A853] to-[#FDE047] transition-all duration-700"
                      style={{ width: `${activeBuildProgressPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-[#C8B99B] mt-2">
                    Комната откроется автоматически сразу после завершения таймера.
                  </p>
                </div>
              )}

              {/* Initially Unlocked Wing */}
              <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#B5A894]">
                    Открыты изначально
                  </span>
                  <span className="text-[11px] text-[#86EFAC]">Доступны сразу</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {CASTLE_INITIAL_UNLOCKED_ROOMS_INFO.map((room) => (
                    <div
                      key={room.roomId}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#4ADE80]/25 bg-[#0F1C14]/65"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#E8F8EE] truncate">
                          {room.name}
                        </div>
                        <div className="text-[10px] text-[#9BC7AB] truncate">
                          {room.locationHint}
                        </div>
                      </div>
                      <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Sequential Buildable Rooms */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#D4A853]">
                    Последовательное расширение замка
                  </h3>
                  <span className="text-[11px] text-[#9E9484]">
                    Каждая новая комната открывается после постройки предыдущей
                  </span>
                </div>

                {CASTLE_CONSTRUCTION_BLUEPRINTS.map((bp) => {
                  const progress = roomProgressMap.get(bp.roomId);
                  const status = progress?.status ?? 'locked';
                  const prereqBp = bp.prerequisiteRoomId
                    ? getCastleRoomBlueprint(bp.prerequisiteRoomId)
                    : null;
                  const prereqMet =
                    !bp.prerequisiteRoomId ||
                    castleState.built_room_ids.includes(bp.prerequisiteRoomId);
                  const levelMet = heroLevel >= bp.minHeroLevel;
                  const goldMet = heroGold >= bp.goldCost;

                  const requiredMaterials = CASTLE_MATERIAL_IDS.filter(
                    (matId) => bp.materials[matId] > 0
                  );
                  const allMaterialsMet = requiredMaterials.every(
                    (matId) => (castleState.materials[matId] ?? 0) >= bp.materials[matId]
                  );

                  const isThisBuilding = status === 'building';
                  const isBuilt = status === 'built';
                  const anotherRoomBuilding = Boolean(activeBuild && activeBuild.room_id !== bp.roomId);

                  const canStart =
                    status === 'available' &&
                    prereqMet &&
                    levelMet &&
                    goldMet &&
                    allMaterialsMet &&
                    !anotherRoomBuilding &&
                    !isHeroSleeping &&
                    !isStartingBuild;

                  const roomRemainingMs =
                    isThisBuilding && progress?.completes_at_ms
                      ? Math.max(0, progress.completes_at_ms - nowMs)
                      : 0;

                  let disabledReason: string | null = null;
                  if (status === 'locked' && prereqBp) {
                    disabledReason = `Сначала постройте: ${prereqBp.name}`;
                  } else if (anotherRoomBuilding) {
                    disabledReason = 'Уже идёт строительство другой комнаты';
                  } else if (isHeroSleeping) {
                    disabledReason = 'Герой сейчас отдыхает';
                  } else if (!levelMet) {
                    disabledReason = `Нужен ${bp.minHeroLevel}-й уровень героя`;
                  } else if (!goldMet || !allMaterialsMet) {
                    disabledReason = 'Недостаточно ресурсов';
                  }

                  return (
                    <div
                      key={bp.roomId}
                      className={`rounded-xl border overflow-hidden transition-colors ${
                        isBuilt
                          ? 'border-[#4ADE80]/35 bg-[#111914]/90'
                          : isThisBuilding
                            ? 'border-[#FBBF24]/60 bg-[#1D160D]/95'
                            : status === 'available'
                              ? 'border-[#D4A853]/35 bg-[#181411]'
                              : 'border-white/10 bg-[#141210]/85 opacity-85'
                      }`}
                    >
                      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-0">
                        {/* Room Preview */}
                        <div className="relative h-36 md:h-auto min-h-[144px] bg-[#0B0B0E] overflow-hidden">
                          <img
                            src={bp.backdropUrl}
                            alt={bp.name}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-cover ${
                              status === 'locked' ? 'grayscale opacity-50' : ''
                            }`}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                          <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px] font-bold text-[#FDE68A]">
                            <span>Этап {bp.order}</span>
                          </div>
                          <div className="absolute bottom-2.5 left-2.5 right-2.5">
                            {isBuilt ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#14532D]/90 border border-[#4ADE80]/50 text-[11px] font-semibold text-[#BBF7D0]">
                                <Check className="w-3 h-3" />
                                Построено
                              </span>
                            ) : isThisBuilding ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#451A03]/92 border border-[#FBBF24]/60 text-[11px] font-semibold text-[#FDE68A] tabular-nums">
                                <Clock className="w-3 h-3" />
                                {roomRemainingMs > 0
                                  ? `Строится · ${formatCastleCountdown(roomRemainingMs)}`
                                  : 'Завершение…'}
                              </span>
                            ) : status === 'available' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2A1F0E]/92 border border-[#D4A853]/55 text-[11px] font-semibold text-[#F5E0A8]">
                                <Hammer className="w-3 h-3" />
                                Доступно к постройке
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 border border-white/20 text-[11px] font-semibold text-[#CBD5E1]">
                                <Lock className="w-3 h-3" />
                                Закрыто
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Room Details & Requirements */}
                        <div className="p-3.5 sm:p-4 flex flex-col justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h4 className="text-sm sm:text-base font-bold text-[#FAF3E3]">
                                {bp.name}
                              </h4>
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#C8B99B]">
                                <Clock className="w-3 h-3 text-[#D4A853]" />
                                Время постройки: {formatCastleDurationLabel(bp.buildDurationSeconds)}
                              </span>
                            </div>
                            <div className="text-[11px] font-medium text-[#D4A853]/90">
                              {bp.locationHint}
                            </div>
                            <p className="text-xs text-[#C5BCB0] leading-relaxed">
                              {bp.description}
                            </p>
                          </div>

                          {/* Requirements List */}
                          {!isBuilt && (
                            <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9484]">
                                Требования и ресурсы
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {prereqBp && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium ${
                                      prereqMet
                                        ? 'border-[#4ADE80]/35 bg-[#12261A] text-[#BBF7D0]'
                                        : 'border-[#F87171]/35 bg-[#2A1215] text-[#FECACA]'
                                    }`}
                                  >
                                    {prereqMet ? (
                                      <Check className="w-3 h-3 text-[#4ADE80]" />
                                    ) : (
                                      <Lock className="w-3 h-3 text-[#F87171]" />
                                    )}
                                    <span>Комната: {prereqBp.name}</span>
                                  </span>
                                )}

                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium ${
                                    levelMet
                                      ? 'border-[#4ADE80]/35 bg-[#12261A] text-[#BBF7D0]'
                                      : 'border-[#F87171]/35 bg-[#2A1215] text-[#FECACA]'
                                  }`}
                                >
                                  <Shield className="w-3 h-3" />
                                  <span>
                                    Уровень {heroLevel}/{bp.minHeroLevel}
                                  </span>
                                </span>

                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium tabular-nums ${
                                    goldMet
                                      ? 'border-[#4ADE80]/35 bg-[#12261A] text-[#BBF7D0]'
                                      : 'border-[#F87171]/35 bg-[#2A1215] text-[#FECACA]'
                                  }`}
                                >
                                  <Coins className="w-3 h-3 text-[#FBBF24]" />
                                  <span>
                                    {heroGold}/{bp.goldCost} зол.
                                  </span>
                                </span>

                                {requiredMaterials.map((matId) => {
                                  const meta = CASTLE_MATERIAL_META[matId];
                                  const need = bp.materials[matId];
                                  const have = castleState.materials[matId] ?? 0;
                                  const ok = have >= need;
                                  return (
                                    <span
                                      key={matId}
                                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium tabular-nums ${
                                        ok
                                          ? 'border-[#4ADE80]/35 bg-[#12261A] text-[#BBF7D0]'
                                          : 'border-[#F87171]/35 bg-[#2A1215] text-[#FECACA]'
                                      }`}
                                    >
                                      <CastleMaterialIcon materialId={matId} className="w-3.5 h-3.5" />
                                      <span>
                                        {meta.shortName}: {have}/{need}
                                      </span>
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Footer Action */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            {isBuilt ? (
                              <>
                                <span className="text-xs text-[#86EFAC] flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5" />
                                  Комната построена и открыта для посещения
                                </span>
                                {onEnterRoom && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onEnterRoom(bp.roomId);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#4ADE80]/50 bg-[#143322] hover:bg-[#1A452E] text-xs font-semibold text-[#BBF7D0] transition-colors cursor-pointer"
                                  >
                                    <span>Войти</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            ) : isThisBuilding ? (
                              <span className="text-xs font-medium text-[#FDE68A] tabular-nums">
                                Идёт строительство — комната откроется через{' '}
                                {roomRemainingMs > 0
                                  ? formatCastleCountdown(roomRemainingMs)
                                  : 'мгновение'}
                              </span>
                            ) : (
                              <>
                                <span className="text-[11px] text-[#9E9484]">
                                  {disabledReason ?? 'Все требования выполнены — можно начинать'}
                                </span>
                                <button
                                  type="button"
                                  disabled={!canStart}
                                  onClick={() => onStartBuild(bp.roomId)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#FBBF24]/70 bg-[#D4A853] hover:bg-[#E5BC6B] disabled:border-white/10 disabled:bg-white/[0.06] disabled:text-[#7D7569] text-xs font-bold text-[#0B0B0E] transition-colors cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Hammer className="w-3.5 h-3.5" />
                                  <span>
                                    {isStartingBuild ? 'Запуск…' : 'Построить'}
                                  </span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* Castle Materials Warehouse Tab */
            <div className="space-y-4">
              <div className="rounded-xl border border-[#D4A853]/30 bg-[#1A150F] p-3.5 flex items-start gap-3">
                <Info className="w-4 h-4 text-[#D4A853] shrink-0 mt-0.5" />
                <div className="text-xs text-[#D5C9B6] leading-relaxed">
                  В инвентаре замка хранятся строительные ресурсы для возведения новых помещений.
                  Добыча материалов (бои и стычки, задания и покупка у торговцев) будет добавлена в
                  следующем обновлении.
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {CASTLE_MATERIAL_IDS.map((matId) => {
                  const meta = CASTLE_MATERIAL_META[matId];
                  const qty = castleState.materials[matId] ?? 0;
                  return (
                    <div
                      key={matId}
                      className={`rounded-xl border ${meta.borderClass} ${meta.bgClass} p-4 flex flex-col justify-between gap-3`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl border border-white/12 bg-black/35 flex items-center justify-center shrink-0">
                            <CastleMaterialIcon materialId={matId} className="w-6 h-6" />
                          </div>
                          <div className="min-w-0">
                            <h3 className={`text-sm font-bold ${meta.textClass}`}>{meta.name}</h3>
                            <p className="text-[11px] text-[#A89E8E]">Ресурс для строительства</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-2xl font-extrabold tabular-nums text-[#FAF3E3] leading-none">
                            {qty}
                          </div>
                          <div className="text-[10px] text-[#9E9484] mt-1">на складе</div>
                        </div>
                      </div>

                      <p className="text-xs text-[#D4CCC0] leading-relaxed">{meta.description}</p>

                      <div className="pt-2.5 border-t border-white/[0.07] space-y-1 text-[11px]">
                        <div className="text-[#C8B99B]">
                          <span className="text-[#8E8577]">Применение: </span>
                          {meta.usageHint}
                        </div>
                        <div className="text-[#C8B99B]">
                          <span className="text-[#8E8577]">Источники: </span>
                          {meta.sourcesHint}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
                <div className="flex items-center gap-2 text-xs text-[#B5A894]">
                  <Crown className="w-4 h-4 text-[#D4A853]" />
                  <span>
                    Открыто доп. комнат: <strong className="text-[#FDE68A]">{builtCount}</strong> из{' '}
                    {totalBuildableCount}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeTab('construction')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#FBBF24]/65 bg-[#D4A853] hover:bg-[#E5BC6B] text-xs font-bold text-[#0B0B0E] transition-colors cursor-pointer"
                >
                  <Hammer className="w-3.5 h-3.5" />
                  <span>Перейти к строительству</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
