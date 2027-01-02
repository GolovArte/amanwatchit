import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Disc3,
  ExternalLink,
  FileArchive,
  Gamepad2,
  Globe,
  HardDrive,
  ImagePlus,
  Keyboard,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import { ApiError, api } from '../../api/client';
import { useToast } from '../../components/Layout';
import {
  CPS_QSOUND_BIOS_PATH,
  NEOGEO_BIOS_PATH,
  PLATFORM_META_BY_NAME,
  PS1_BIOS_PATH,
  RETRO_PLATFORMS,
  SATURN_BIOS_PATH,
  isDiscCore,
  isNetplayCapableCore,
  type RetroPlatform,
} from '../retro/emulatorConfig';
import {
  PLATFORM_CONTROL_SPECS,
  resolveControlsPlatformKey,
  type ControlButtonKey,
} from '../../data/gameControls';
import type { RetroGameDTO, RetroPlatformDTO } from '../../types';

function sanitizeControlsForPayload(
  values: Record<string, string>,
  allowedButtons: readonly ControlButtonKey[]
): Record<string, string> | undefined {
  const allowedSet = new Set<string>(allowedButtons);
  const out: Record<string, string> = {};
  let count = 0;
  for (const [key, val] of Object.entries(values)) {
    if (!allowedSet.has(key)) continue;
    const trimmed = val.trim();
    if (!trimmed) continue;
    out[key] = trimmed;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

const ControlsEditorFields: React.FC<{
  platform: RetroPlatformDTO;
  values: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  defaultOpen?: boolean;
}> = ({ platform, values, onChange, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const spec = PLATFORM_CONTROL_SPECS[resolveControlsPlatformKey(platform)];
  const filledCount = spec.buttons.filter((btn) => Boolean(values[btn]?.trim())).length;

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Keyboard className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
          <span className="text-xs font-medium text-[#D4D0C8]">
            Подписи кнопок управления ({spec.label}, необязательно)
          </span>
          {filledCount > 0 && (
            <span className="rounded border border-[#D4A853]/35 bg-[#D4A853]/12 px-1.5 py-0.5 font-mono text-[10px] text-[#E9CA86]">
              Заполнено: {filledCount}
            </span>
          )}
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-[#9A968E] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#9A968E] shrink-0" />
        )}
      </button>

      {open && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-white/[0.06] space-y-2.5">
          <p className="text-[11px] text-[#9A968E]">
            Оставьте поля пустыми, чтобы использовать базовые подписи для {spec.label}. Заполненные
            значения отобразятся в блоке «Управление» на странице игры.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {spec.buttons.map((btn) => {
              const consoleLabel = spec.consoleLabels[btn] ?? btn;
              const defaultPlaceholder = spec.defaults[btn] ?? '';
              return (
                <label
                  key={btn}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-[#141419] px-2.5 py-1.5"
                >
                  <span
                    className="min-w-[44px] text-center rounded border border-[#D4A853]/30 bg-[#D4A853]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#D4A853] shrink-0"
                    title={`RetroPad: ${btn}`}
                  >
                    {consoleLabel}
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={values[btn] ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...values,
                        [btn]: e.target.value,
                      })
                    }
                    placeholder={defaultPlaceholder}
                    className="w-full min-w-0 bg-transparent text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const ACCEPT_BY_PLATFORM: Record<RetroPlatform, string> = {
  NES: '.zip,.nes,.unf,.unif,.fds',
  SNES: '.zip,.sfc,.smc,.fig,.swc',
  'Sega Mega Drive': '.zip,.md,.gen,.smd,.bin,.sg',
  'Game Boy / Color': '.zip,.gb,.gbc',
  GBA: '.zip,.gba',
  'Nintendo 64': '.zip,.z64,.n64,.v64',
  PS1: '.chd',
  'Neo Geo': '.zip',
  'Capcom Arcade': '.zip',
  'Sega Saturn': '.chd',
};

const FORMAT_HINT_BY_PLATFORM: Record<RetroPlatform, string> = {
  NES: '.zip или .nes / .fds (сырой ROM упакуется в .zip автоматически, до 128 МБ)',
  SNES: '.zip или .sfc / .smc (сырой ROM упакуется в .zip автоматически, до 128 МБ)',
  'Sega Mega Drive': '.zip или .md / .gen / .bin / .smd (упакуется в .zip автоматически, до 128 МБ)',
  'Game Boy / Color': '.zip или .gb / .gbc (сырой ROM упакуется в .zip автоматически, до 128 МБ)',
  GBA: '.zip или .gba (сырой ROM упакуется в .zip автоматически, до 128 МБ)',
  'Nintendo 64': '.zip (рекомендуется) или .z64 / .n64 / .v64 (упакуется в .zip автоматически, до 128 МБ). BIOS не требуется',
  PS1: 'Строго CD-образ .chd (архивы .zip для PS1 не допускаются, до 700 МБ)',
  'Neo Geo': 'Набор ROM FBNeo в .zip с точным именем (mslug.zip, kof98.zip). Нужен BIOS /bios/neogeo.zip',
  'Capcom Arcade': 'Набор ROM FBNeo Non-merged в .zip с точным именем (dino.zip, avsp.zip, mvsc.zip). Опциональный BIOS для QSound: /bios/qsound.zip',
  'Sega Saturn': 'CD-образ .chd (архивы .zip не допускаются, до 700 МБ). Нужен BIOS /bios/saturn_bios.bin',
};

export function AdminRetroGamesPanel() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const romInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Add-game form state
  const [platform, setPlatform] = useState<RetroPlatformDTO>('Sega Mega Drive');
  const [title, setTitle] = useState('');
  const [romPath, setRomPath] = useState('');
  const [sizeMB, setSizeMB] = useState<number | undefined>(undefined);
  const [autoZipped, setAutoZipped] = useState(false);
  const [uploadedRomName, setUploadedRomName] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [yearInput, setYearInput] = useState('');
  const [biosPath, setBiosPath] = useState('');
  const [description, setDescription] = useState('');
  const [maxPlayers, setMaxPlayers] = useState('1');
  const [netplaySupported, setNetplaySupported] = useState(false);
  const [coverName, setCoverName] = useState('');
  const [gameParentUrl, setGameParentUrl] = useState('');
  const [controlsDraft, setControlsDraft] = useState<Record<string, string>>({});

  const [romUploading, setRomUploading] = useState(false);
  const [romUploadProgress, setRomUploadProgress] = useState(0);
  const [coverUploading, setCoverUploading] = useState(false);

  // Inline edit state for admin-managed games
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editBiosPath, setEditBiosPath] = useState('');
  const [editMaxPlayers, setEditMaxPlayers] = useState('1');
  const [editNetplaySupported, setEditNetplaySupported] = useState(false);
  const [editCoverName, setEditCoverName] = useState('');
  const [editGameParentUrl, setEditGameParentUrl] = useState('');
  const [editControlsDraft, setEditControlsDraft] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Access & playtime rewards settings state
  const [publicAccessEnabled, setPublicAccessEnabled] = useState(false);
  const [playtimeRewardsEnabled, setPlaytimeRewardsEnabled] = useState(true);
  const [playtimeIntervalMinutes, setPlaytimeIntervalMinutes] = useState('10');
  const [playtimeCoinsPerInterval, setPlaytimeCoinsPerInterval] = useState('10');
  const [playtimeDailyCapCoins, setPlaytimeDailyCapCoins] = useState('50');

  const selectedMeta = PLATFORM_META_BY_NAME[platform];
  const selectedCoreFolder =
    platform === 'Capcom Arcade'
      ? 'cps'
      : selectedMeta.core === 'segaMD'
        ? 'sega-md'
        : selectedMeta.core === 'segaSaturn'
          ? 'saturn'
          : selectedMeta.core === 'fbneo'
            ? 'neogeo'
            : selectedMeta.core;
  const selectedNetplayCapable = isNetplayCapableCore(selectedMeta.core);

  const gamesQuery = useQuery({
    queryKey: ['retro-games'],
    queryFn: api.listRetroGames,
  });

  const rewardsSettingsQuery = useQuery({
    queryKey: ['admin-retro-rewards-settings'],
    queryFn: api.getAdminRetroRewardsSettings,
  });

  useEffect(() => {
    const s = rewardsSettingsQuery.data;
    if (!s) return;
    setPublicAccessEnabled(s.publicAccessEnabled);
    setPlaytimeRewardsEnabled(s.playtimeRewardsEnabled);
    setPlaytimeIntervalMinutes(String(s.playtimeIntervalMinutes));
    setPlaytimeCoinsPerInterval(String(s.playtimeCoinsPerInterval));
    setPlaytimeDailyCapCoins(String(s.playtimeDailyCapCoins));
  }, [rewardsSettingsQuery.data]);

  const saveRewardsSettingsMutation = useMutation({
    mutationFn: () => {
      const parsedInterval = Number(playtimeIntervalMinutes);
      const parsedCoins = Number(playtimeCoinsPerInterval);
      const parsedCap = Number(playtimeDailyCapCoins);
      return api.updateAdminRetroRewardsSettings({
        publicAccessEnabled,
        playtimeRewardsEnabled,
        playtimeIntervalMinutes: parsedInterval,
        playtimeCoinsPerInterval: parsedCoins,
        playtimeDailyCapCoins: parsedCap,
      });
    },
    onSuccess: (updated) => {
      setPublicAccessEnabled(updated.publicAccessEnabled);
      setPlaytimeRewardsEnabled(updated.playtimeRewardsEnabled);
      setPlaytimeIntervalMinutes(String(updated.playtimeIntervalMinutes));
      setPlaytimeCoinsPerInterval(String(updated.playtimeCoinsPerInterval));
      setPlaytimeDailyCapCoins(String(updated.playtimeDailyCapCoins));
      void queryClient.invalidateQueries({ queryKey: ['admin-retro-rewards-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['retro-config'] });
      notify('Настройки доступа и наград раздела «Ретро» сохранены.', 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось сохранить настройки раздела «Ретро».',
        'error'
      );
    },
  });

  const handleSaveRewardsSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveRewardsSettingsMutation.isPending) return;
    saveRewardsSettingsMutation.mutate();
  };

  const adminCount = useMemo(
    () => (gamesQuery.data ?? []).filter((g) => g.source === 'admin').length,
    [gamesQuery.data]
  );

  const resetForm = () => {
    setTitle('');
    setRomPath('');
    setSizeMB(undefined);
    setAutoZipped(false);
    setUploadedRomName('');
    setCoverUrl('');
    setYearInput('');
    setBiosPath('');
    setDescription('');
    setMaxPlayers('1');
    setNetplaySupported(false);
    setCoverName('');
    setGameParentUrl('');
    setControlsDraft({});
    setRomUploadProgress(0);
    if (romInputRef.current) romInputRef.current.value = '';
    if (coverInputRef.current) coverInputRef.current.value = '';
  };

  const handlePlatformChange = (nextPlatform: RetroPlatformDTO) => {
    setPlatform(nextPlatform);
    const nextMeta = PLATFORM_META_BY_NAME[nextPlatform];
    if (!isNetplayCapableCore(nextMeta.core)) {
      setNetplaySupported(false);
    }
    if (nextMeta.core !== 'fbneo') {
      setGameParentUrl('');
    }
    if (
      nextPlatform !== 'PS1' &&
      nextPlatform !== 'Neo Geo' &&
      nextPlatform !== 'Capcom Arcade' &&
      nextPlatform !== 'Sega Saturn'
    ) {
      setBiosPath('');
    }
    // If an uploaded ROM no longer matches the new core's required extension (.zip vs .chd), clear it
    if (romPath) {
      if (!romPath.toLowerCase().endsWith(nextMeta.expectedExt)) {
        setRomPath('');
        setSizeMB(undefined);
        setUploadedRomName('');
        setAutoZipped(false);
      }
    }
  };

  const handleRomFileSelected = async (file: File | null) => {
    if (!file || romUploading) return;
    setRomUploading(true);
    setRomUploadProgress(0);
    try {
      const result = await api.uploadRetroRom(
        file,
        selectedMeta.core,
        (pct) => {
          setRomUploadProgress(pct);
        },
        selectedMeta.id
      );
      setRomPath(result.rom_path);
      setSizeMB(result.size_mb);
      setUploadedRomName(result.original_name);
      setAutoZipped(result.auto_zipped);
      if (!title.trim() && result.suggested_title) {
        setTitle(result.suggested_title);
      }
      notify(
        result.auto_zipped
          ? `ROM загружен и автоматически упакован в .zip (${result.size_mb} МБ).`
          : `ROM загружен на сервер (${result.size_mb} МБ).`,
        'success'
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : 'Не удалось загрузить ROM-файл.', 'error');
    } finally {
      setRomUploading(false);
      if (romInputRef.current) romInputRef.current.value = '';
    }
  };

  const handleCoverFileSelected = async (file: File | null) => {
    if (!file || coverUploading) return;
    setCoverUploading(true);
    try {
      const result = await api.uploadRetroCover(file);
      setCoverUrl(result.cover_url);
      notify('Обложка загружена и оптимизирована.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : 'Не удалось загрузить обложку.', 'error');
    } finally {
      setCoverUploading(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const trimmedYear = yearInput.trim();
      const parsedYear = trimmedYear ? Number(trimmedYear) : undefined;
      const parsedMaxPlayers = Math.min(8, Math.max(1, Number(maxPlayers) || 1));
      const spec = PLATFORM_CONTROL_SPECS[resolveControlsPlatformKey(platform)];
      const sanitizedControls = sanitizeControlsForPayload(controlsDraft, spec.buttons);
      return api.createRetroGame({
        title: title.trim(),
        platform,
        core: selectedMeta.core,
        romPath: romPath.trim(),
        cover: coverUrl.trim() || undefined,
        biosPath:
          (platform === 'PS1' ||
            platform === 'Neo Geo' ||
            platform === 'Capcom Arcade' ||
            platform === 'Sega Saturn') &&
          biosPath.trim()
            ? biosPath.trim()
            : undefined,
        sizeMB,
        year: parsedYear,
        description: description.trim() || undefined,
        maxPlayers: parsedMaxPlayers,
        netplaySupported: selectedNetplayCapable ? netplaySupported : false,
        coverName: coverName.trim() || undefined,
        gameParentUrl:
          selectedMeta.core === 'fbneo' && gameParentUrl.trim() ? gameParentUrl.trim() : undefined,
        controls: sanitizedControls,
      });
    },
    onSuccess: (created) => {
      notify(`Игра «${created.title}» добавлена в каталог эмулятора.`, 'success');
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ['retro-games'] });
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось добавить игру в каталог.', 'error');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (game: RetroGameDTO) => {
      const trimmedYear = editYear.trim();
      const parsedMaxPlayers = Math.min(8, Math.max(1, Number(editMaxPlayers) || 1));
      const spec = PLATFORM_CONTROL_SPECS[resolveControlsPlatformKey(game.platform, game.core)];
      const sanitizedControls = sanitizeControlsForPayload(editControlsDraft, spec.buttons);
      return api.updateRetroGame(game.id, {
        title: editTitle.trim(),
        year: trimmedYear ? Number(trimmedYear) : null,
        description: editDescription.trim() || null,
        biosPath: editBiosPath.trim() || null,
        maxPlayers: parsedMaxPlayers,
        netplaySupported: isNetplayCapableCore(game.core) ? editNetplaySupported : false,
        coverName: editCoverName.trim() || null,
        gameParentUrl: game.core === 'fbneo' ? editGameParentUrl.trim() || null : null,
        controls: sanitizedControls ?? null,
      });
    },
    onSuccess: (updated) => {
      notify(`Карточка «${updated.title}» обновлена.`, 'success');
      setEditingId(null);
      void queryClient.invalidateQueries({ queryKey: ['retro-games'] });
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось обновить карточку.', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (gameId: string) => api.deleteRetroGame(gameId),
    onSuccess: (res) => {
      notify(
        res.deleted_file
          ? 'Игра и её ROM-файл удалены с сервера.'
          : 'Игра удалена из каталога.',
        'success'
      );
      setConfirmDeleteId(null);
      if (editingId === res.deleted_id) setEditingId(null);
      void queryClient.invalidateQueries({ queryKey: ['retro-games'] });
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.detail : 'Не удалось удалить игру.', 'error');
    },
  });

  const cleanupOrphansMutation = useMutation({
    mutationFn: () => api.cleanupOrphanRetroRoms(),
    onSuccess: (res) => {
      const freedMb = (res.freed_bytes / (1024 * 1024)).toFixed(2);
      if (res.deleted_files === 0 && res.deleted_tmp === 0) {
        notify('Неиспользуемых ROM-файлов (старше 24 ч) не найдено.', 'info');
      } else {
        notify(
          `Очищено файлов: ROM — ${res.deleted_files}, временных — ${res.deleted_tmp} (освобождено ${freedMb} МБ).`,
          'success'
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['retro-games'] });
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось выполнить очистку неиспользуемых ROM.',
        'error'
      );
    },
  });

  const startEdit = (game: RetroGameDTO) => {
    setEditingId(game.id);
    setEditTitle(game.title);
    setEditYear(typeof game.year === 'number' ? String(game.year) : '');
    setEditDescription(game.description ?? '');
    setEditBiosPath(game.biosPath ?? '');
    setEditMaxPlayers(String(game.maxPlayers ?? 1));
    setEditNetplaySupported(Boolean(game.netplaySupported && isNetplayCapableCore(game.core)));
    setEditCoverName(game.coverName ?? '');
    setEditGameParentUrl(game.gameParentUrl ?? '');
    setEditControlsDraft(game.controls ? { ...game.controls } : {});
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !romPath.trim() || createMutation.isPending) return;
    createMutation.mutate();
  };

  return (
    <div className="space-y-8">
      {/* Top Info Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl border border-white/[0.08] bg-[#141419]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-5 h-5 text-[#D4A853]" />
            <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
              Ретро-эмулятор — управление ROM
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#9A968E] leading-relaxed">
            {rewardsSettingsQuery.data?.publicAccessEnabled ? (
              <>
                Раздел <span className="font-mono text-[#D4D0C8]">/retro</span> открыт для всех
                авторизованных участников клуба. Загрузка и управление ROM доступны только
                администратору.
              </>
            ) : (
              <>
                Страница <span className="font-mono text-[#D4D0C8]">/retro</span> и загрузка ROM
                сейчас скрыты от участников и доступны только администратору.
              </>
            )}{' '}
            Загруженные сырые картриджные ROM автоматически упаковываются в{' '}
            <span className="font-mono text-[#D4D0C8]">.zip</span>.
          </p>
        </div>

        <Link
          to="/retro"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] transition-colors whitespace-nowrap shrink-0"
        >
          <span>Открыть витрину эмулятора</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </Link>
      </div>

      {/* Access & Playtime Rewards Settings */}
      <section className="rounded-xl border border-white/[0.08] bg-[#141419] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#D4A853]" />
            <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
              Настройки доступа и наград
            </h3>
          </div>
          <span className="text-xs text-[#9A968E]">
            Анти-AFK: активная вкладка + ввод + смена кадров
          </span>
        </div>

        {rewardsSettingsQuery.isLoading ? (
          <div className="text-xs text-[#9A968E] py-2">Загрузка настроек…</div>
        ) : (
          <form onSubmit={handleSaveRewardsSettings} className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {/* Public Access Toggle */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`mt-0.5 w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      publicAccessEnabled
                        ? 'border-[#D4A853]/45 bg-[#D4A853]/12 text-[#D4A853]'
                        : 'border-white/10 bg-[#141419] text-[#9A968E]'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F5F3EE]">
                      Открыть раздел «Ретро» для всех пользователей
                    </div>
                    <p className="mt-1 text-[11px] text-[#9A968E] leading-relaxed">
                      Показывает пункт «Ретро» в меню и открывает доступ к эмулятору всем
                      авторизованным участникам. Админ-загрузка ROM остаётся закрытой.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={publicAccessEnabled}
                  aria-label="Открыть раздел Ретро для всех пользователей"
                  onClick={() => setPublicAccessEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer mt-0.5 ${
                    publicAccessEnabled
                      ? 'border-[#D4A853] bg-[#D4A853]/85'
                      : 'border-white/15 bg-[#141419]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                      publicAccessEnabled
                        ? 'translate-x-5 bg-[#0B0B0E]'
                        : 'translate-x-1 bg-[#9A968E]'
                    }`}
                  />
                </button>
              </div>

              {/* Playtime Rewards Toggle */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`mt-0.5 w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      playtimeRewardsEnabled
                        ? 'border-[#D4A853]/45 bg-[#D4A853]/12 text-[#D4A853]'
                        : 'border-white/10 bg-[#141419] text-[#9A968E]'
                    }`}
                  >
                    <Coins className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F5F3EE]">
                      Награды за активное время игры
                    </div>
                    <p className="mt-1 text-[11px] text-[#9A968E] leading-relaxed">
                      Автоматически начисляет клубные е-баллы за каждые N минут реальной игры в
                      эмуляторе с дневным ограничением.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={playtimeRewardsEnabled}
                  aria-label="Включить награды за активное время игры"
                  onClick={() => setPlaytimeRewardsEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer mt-0.5 ${
                    playtimeRewardsEnabled
                      ? 'border-[#D4A853] bg-[#D4A853]/85'
                      : 'border-white/15 bg-[#141419]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                      playtimeRewardsEnabled
                        ? 'translate-x-5 bg-[#0B0B0E]'
                        : 'translate-x-1 bg-[#9A968E]'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Numeric Parameters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="retro-playtime-interval"
                  className="block text-xs font-medium text-[#D4D0C8]"
                >
                  Интервал (минут, 1–60)
                </label>
                <input
                  id="retro-playtime-interval"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  required
                  value={playtimeIntervalMinutes}
                  onChange={(e) => setPlaytimeIntervalMinutes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
                />
                <p className="text-[11px] text-[#9A968E]">
                  Через сколько минут активной игры выдаётся награда
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="retro-playtime-coins"
                  className="block text-xs font-medium text-[#D4D0C8]"
                >
                  Е-баллов за интервал (1–200)
                </label>
                <input
                  id="retro-playtime-coins"
                  type="number"
                  min={1}
                  max={200}
                  step={1}
                  required
                  value={playtimeCoinsPerInterval}
                  onChange={(e) => setPlaytimeCoinsPerInterval(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
                />
                <p className="text-[11px] text-[#9A968E]">
                  Сколько е-баллов начисляется за один интервал
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="retro-playtime-cap"
                  className="block text-xs font-medium text-[#D4D0C8]"
                >
                  Дневной лимит е-баллов (0–1000)
                </label>
                <input
                  id="retro-playtime-cap"
                  type="number"
                  min={0}
                  max={1000}
                  step={1}
                  required
                  value={playtimeDailyCapCoins}
                  onChange={(e) => setPlaytimeDailyCapCoins(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-sm font-mono tabular-nums text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
                />
                <p className="text-[11px] text-[#9A968E]">
                  Максимум е-баллов в сутки на участника (0 — начисление отключено)
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-white/[0.07]">
              <button
                type="submit"
                disabled={saveRewardsSettingsMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {saveRewardsSettingsMutation.isPending ? 'Сохраняем…' : 'Сохранить настройки'}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Add New ROM Form */}
      <section className="rounded-xl border border-white/[0.08] bg-[#141419] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
          <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
            Добавить игру в каталог
          </h3>
          <span className="text-xs font-mono text-[#9A968E]">
            Ядро: <span className="text-[#D4A853]">{selectedMeta.core}</span>
          </span>
        </div>

        <form onSubmit={handleCreateSubmit} className="space-y-5">
          {/* Platform Picker */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#D4D0C8]">
              1. Выберите консоль
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {RETRO_PLATFORMS.map((meta) => {
                const active = platform === meta.platform;
                return (
                  <button
                    key={meta.platform}
                    type="button"
                    onClick={() => handlePlatformChange(meta.platform)}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#D4A853] bg-[#D4A853]/12 text-[#F5F3EE]'
                        : 'border-white/[0.08] bg-[#0B0B0E] text-[#9A968E] hover:border-white/20 hover:text-[#F5F3EE]'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{meta.shortLabel}</div>
                    <div className="mt-0.5 text-[10px] font-mono opacity-80">
                      {meta.core} · {meta.expectedExt}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#9A968E]">{FORMAT_HINT_BY_PLATFORM[platform]}</p>
          </div>

          {/* Step 2: Upload ROM or enter server path */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#D4D0C8]">
                2. Загрузите файл ROM на сервер
              </label>
              <input
                ref={romInputRef}
                type="file"
                accept={ACCEPT_BY_PLATFORM[platform]}
                onChange={(e) => void handleRomFileSelected(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <div className="rounded-xl border border-dashed border-white/15 bg-[#0B0B0E] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg border border-white/10 bg-[#141419] flex items-center justify-center text-[#D4A853] shrink-0">
                      {isDiscCore(selectedMeta.core) ? (
                        <Disc3 className="w-4 h-4" />
                      ) : (
                        <FileArchive className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F5F3EE] truncate">
                        {uploadedRomName || 'Файл ещё не выбран'}
                      </p>
                      <p className="text-[11px] text-[#9A968E]">
                        {romPath
                          ? `${sizeMB ?? '?'} МБ${autoZipped ? ' · упакован в .zip' : ''}`
                          : `Формат: ${selectedMeta.expectedExt}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={romUploading}
                    onClick={() => romInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4A853]/50 bg-[#D4A853]/12 text-xs font-medium text-[#F5F3EE] hover:bg-[#D4A853]/20 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{romUploading ? `Загрузка ${romUploadProgress}%` : 'Выбрать файл'}</span>
                  </button>
                </div>

                {romUploading && (
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#D4A853] transition-all duration-150"
                      style={{ width: `${Math.max(5, romUploadProgress)}%` }}
                    />
                  </div>
                )}

                <div className="pt-1 border-t border-white/[0.06]">
                  <label className="block text-[11px] text-[#9A968E] mb-1">
                    Путь на сервере (заполняется автоматически после загрузки или можно указать вручную)
                  </label>
                  <input
                    type="text"
                    value={romPath}
                    onChange={(e) => setRomPath(e.target.value)}
                    placeholder={`/roms/uploads/${selectedCoreFolder}/game${selectedMeta.expectedExt}`}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-white/10 bg-[#141419] text-xs font-mono text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
                  />
                </div>
              </div>
            </div>

            {/* Cover Upload */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#D4D0C8]">
                Обложка игры (необязательно)
              </label>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                onChange={(e) => void handleCoverFileSelected(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <div className="rounded-xl border border-white/10 bg-[#0B0B0E] p-4 flex items-center gap-4 h-[calc(100%-24px)]">
                <div className="w-24 aspect-[16/10] rounded-lg border border-white/10 bg-[#141419] overflow-hidden flex items-center justify-center shrink-0">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt="Предпросмотр обложки"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="w-5 h-5 text-[#68655F]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={coverUploading}
                      onClick={() => coverInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#141419] text-xs font-medium text-[#E8E6E0] hover:border-[#D4A853]/50 hover:text-[#D4A853] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{coverUploading ? 'Загрузка…' : 'Загрузить обложку'}</span>
                    </button>
                    {coverUrl && (
                      <button
                        type="button"
                        onClick={() => setCoverUrl('')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#9A968E] hover:text-[#FCA5A5] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Убрать</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9A968E] leading-snug">
                    PNG, JPEG, WebP или GIF до 5 МБ. Если не загружать — на карточке отобразится
                    стилизованный картридж/диск.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Step 3: Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-3 space-y-1.5">
              <label className="block text-xs font-medium text-[#D4D0C8]">
                3. Название игры
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Например: Contra: Hard Corps"
                maxLength={140}
                required
                className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#D4D0C8]">
                Год релиза
              </label>
              <input
                type="number"
                min={1970}
                max={2100}
                value={yearInput}
                onChange={(e) => setYearInput(e.target.value)}
                placeholder="1994"
                className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-sm font-mono text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#D4D0C8]">
                Макс. игроков (1–8)
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-sm font-mono text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#D4D0C8]">
                Имя для поиска обложки (coverName)
              </label>
              <input
                type="text"
                value={coverName}
                onChange={(e) => setCoverName(e.target.value)}
                maxLength={160}
                placeholder="Опционально (например, Metal Slug)"
                className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
              />
            </div>

            <div className="flex items-end pb-1">
              <label
                className={`inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] w-full ${
                  selectedNetplayCapable ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedNetplayCapable && netplaySupported}
                  disabled={!selectedNetplayCapable}
                  onChange={(e) => setNetplaySupported(e.target.checked)}
                  className="accent-[#D4A853] w-4 h-4"
                />
                <span className="text-xs text-[#D4D0C8]">
                  {selectedNetplayCapable
                    ? 'Поддержка Netplay (мультиплеер)'
                    : 'Netplay недоступен для 3D-ядра'}
                </span>
              </label>
            </div>
          </div>

          {(platform === 'PS1' ||
            platform === 'Neo Geo' ||
            platform === 'Capcom Arcade' ||
            platform === 'Sega Saturn') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#D4D0C8]">
                  {platform === 'Capcom Arcade'
                    ? 'Путь к BIOS на сервере (опционально для QSound, по умолчанию /bios/qsound.zip)'
                    : 'Путь к BIOS на сервере (по умолчанию подставляется из конфига)'}
                </label>
                <input
                  type="text"
                  value={biosPath}
                  onChange={(e) => setBiosPath(e.target.value)}
                  placeholder={
                    platform === 'Neo Geo'
                      ? NEOGEO_BIOS_PATH
                      : platform === 'Capcom Arcade'
                        ? CPS_QSOUND_BIOS_PATH
                        : platform === 'Sega Saturn'
                          ? SATURN_BIOS_PATH
                          : PS1_BIOS_PATH
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-xs font-mono text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
                />
              </div>

              {selectedMeta.core === 'fbneo' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#D4D0C8]">
                    Родительский ROM для клонов (gameParentUrl, опционально)
                  </label>
                  <input
                    type="text"
                    value={gameParentUrl}
                    onChange={(e) => setGameParentUrl(e.target.value)}
                    placeholder={
                      platform === 'Capcom Arcade'
                        ? '/roms/cps/sfiii3.zip'
                        : '/roms/uploads/neogeo/mslug.zip'
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-xs font-mono text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
                  />
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#D4D0C8]">
              Краткое описание (необязательно)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={600}
              placeholder="Пара слов об игре для карточки на витрине…"
              className="w-full px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#0B0B0E] text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60 resize-y"
            />
          </div>

          <ControlsEditorFields
            platform={platform}
            values={controlsDraft}
            onChange={setControlsDraft}
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-lg border border-white/10 bg-[#0B0B0E] text-xs font-medium text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
            >
              Очистить
            </button>
            <button
              type="submit"
              disabled={!title.trim() || !romPath.trim() || romUploading || createMutation.isPending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{createMutation.isPending ? 'Сохраняем…' : 'Добавить в каталог'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Catalog List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h3 className="font-display text-lg font-semibold text-[#F5F3EE]">
              Каталог игр ({gamesQuery.data?.length ?? 0})
            </h3>
            <span className="text-xs text-[#9A968E]">
              Через админку: <span className="font-mono text-[#F5F3EE]">{adminCount}</span>
            </span>
          </div>

          <button
            type="button"
            disabled={cleanupOrphansMutation.isPending}
            onClick={() => cleanupOrphansMutation.mutate()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#141419] text-xs font-medium text-[#D4D0C8] hover:border-[#D4A853]/50 hover:text-[#D4A853] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>
              {cleanupOrphansMutation.isPending
                ? 'Очищаем…'
                : 'Очистить неиспользуемые ROM'}
            </span>
          </button>
        </div>

        {gamesQuery.isLoading ? (
          <div className="p-8 rounded-xl border border-white/[0.08] bg-[#141419] text-center text-sm text-[#9A968E]">
            Загрузка каталога ретро-игр…
          </div>
        ) : gamesQuery.isError ? (
          <div className="p-6 rounded-xl border border-[#EF4444]/30 bg-[#1D1214] text-sm text-[#FCA5A5]">
            Не удалось загрузить список игр:{' '}
            {gamesQuery.error instanceof ApiError ? gamesQuery.error.detail : 'ошибка сервера.'}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#141419] overflow-hidden">
            {(gamesQuery.data ?? []).map((game) => {
              const isEditing = editingId === game.id;
              const isConfirmDelete = confirmDeleteId === game.id;
              const meta = PLATFORM_META_BY_NAME[game.platform];

              return (
                <div key={game.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-16 aspect-[16/10] rounded-lg border border-white/10 bg-[#0B0B0E] overflow-hidden flex items-center justify-center shrink-0">
                        {game.cover ? (
                          <img
                            src={game.cover}
                            alt={game.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Gamepad2 className="w-5 h-5" style={{ color: meta.accentHex }} />
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#F5F3EE] truncate">
                            {game.title}
                          </span>
                          <span
                            className="text-[11px] font-medium"
                            style={{ color: meta.accentHex }}
                          >
                            {meta.shortLabel}
                          </span>
                          <span className="text-[11px] font-mono text-[#9A968E]">
                            {game.core}
                          </span>
                          {typeof game.year === 'number' && (
                            <span className="text-[11px] font-mono text-[#9A968E]">
                              {game.year}
                            </span>
                          )}
                          {typeof game.sizeMB === 'number' && (
                            <span className="text-[11px] font-mono text-[#9A968E]">
                              {game.sizeMB} МБ
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                          <span className="font-mono text-[#9A968E] break-all">{game.romPath}</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              game.file_exists ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                            }`}
                          >
                            {game.file_exists ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Файл готов
                              </>
                            ) : (
                              <>
                                <AlertCircle className="w-3.5 h-3.5" />
                                Файл не загружен
                              </>
                            )}
                          </span>
                          <span className="text-[#68655F]">
                            {game.source === 'admin' ? 'Загружен в админке' : 'Встроен в games.ts'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {game.source === 'admin' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingId(null) : startEdit(game))}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-medium text-[#D4D0C8] hover:border-[#D4A853]/50 hover:text-[#D4A853] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{isEditing ? 'Отмена' : 'Изменить'}</span>
                        </button>

                        {isConfirmDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deleteMutation.isPending}
                              onClick={() => deleteMutation.mutate(game.id)}
                              className="px-3 py-1.5 rounded-lg bg-[#EF4444] text-white text-xs font-semibold hover:bg-[#DC2626] disabled:opacity-50 cursor-pointer"
                            >
                              Удалить
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#9A968E] hover:text-[#F5F3EE] cursor-pointer"
                            >
                              Нет
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(game.id)}
                            aria-label={`Удалить ${game.title}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-medium text-[#FCA5A5] hover:border-[#EF4444]/50 hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Удалить</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div className="pt-3 mt-2 border-t border-white/[0.07] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Название игры"
                          className="sm:col-span-2 px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
                        />
                        <input
                          type="number"
                          min={1970}
                          max={2100}
                          value={editYear}
                          onChange={(e) => setEditYear(e.target.value)}
                          placeholder="Год"
                          className="px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-mono text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
                        />
                        <input
                          type="number"
                          min={1}
                          max={8}
                          value={editMaxPlayers}
                          onChange={(e) => setEditMaxPlayers(e.target.value)}
                          placeholder="Игроков (1–8)"
                          aria-label="Максимум игроков"
                          className="px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-mono text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={editBiosPath}
                          onChange={(e) => setEditBiosPath(e.target.value)}
                          placeholder={
                            game.platform === 'Capcom Arcade'
                              ? 'Опциональный BIOS (по умолчанию /bios/qsound.zip)'
                              : 'Путь к BIOS (например /bios/neogeo.zip)'
                          }
                          className="px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-mono text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
                        />
                        <input
                          type="text"
                          value={editCoverName}
                          onChange={(e) => setEditCoverName(e.target.value)}
                          placeholder="coverName (для libretro-обложки)"
                          className="px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
                        />
                        <label
                          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] ${
                            isNetplayCapableCore(game.core)
                              ? 'cursor-pointer'
                              : 'opacity-50 cursor-not-allowed'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isNetplayCapableCore(game.core) && editNetplaySupported}
                            disabled={!isNetplayCapableCore(game.core)}
                            onChange={(e) => setEditNetplaySupported(e.target.checked)}
                            className="accent-[#D4A853] w-3.5 h-3.5"
                          />
                          <span className="text-xs text-[#D4D0C8]">Netplay</span>
                        </label>
                      </div>

                      {game.core === 'fbneo' && (
                        <input
                          type="text"
                          value={editGameParentUrl}
                          onChange={(e) => setEditGameParentUrl(e.target.value)}
                          placeholder="gameParentUrl для клонов FBNeo (например /roms/uploads/neogeo/mslug.zip)"
                          className="w-full px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs font-mono text-[#F5F3EE] placeholder:text-[#68655F] focus:outline-none focus:border-[#D4A853]/60"
                        />
                      )}

                      <ControlsEditorFields
                        platform={game.platform}
                        values={editControlsDraft}
                        onChange={setEditControlsDraft}
                        defaultOpen={Boolean(game.controls && Object.keys(game.controls).length > 0)}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <input
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          placeholder="Описание (необязательно)"
                          className="sm:col-span-3 px-3 py-2 rounded-lg border border-white/12 bg-[#0B0B0E] text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D4A853]/60"
                        />
                        <button
                          type="button"
                          disabled={!editTitle.trim() || updateMutation.isPending}
                          onClick={() => updateMutation.mutate(game)}
                          className="px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0B0E] text-xs font-semibold hover:bg-[#E5BC6B] disabled:opacity-50 cursor-pointer"
                        >
                          {updateMutation.isPending ? 'Сохранение…' : 'Сохранить'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
