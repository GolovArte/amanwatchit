import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronRight,
  ClipboardPaste,
  Gift,
  HardDriveDownload,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Save,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useToast } from '../../components/Layout';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import {
  COSMETIC_SHOP_EFFECT_TYPES,
  getEffectPercent,
  getEffectSubwayColor,
  getEffectTargetItemId,
  getSubwayDinoColorOption,
  isCosmeticEffect,
  isPepegaPassiveEffect,
  isPercentPassiveEffect,
  isSubwayColorEffect,
  isTargetedPassiveEffect,
  PEPEGA_SHOP_EFFECT_TYPES,
  SHOP_CATEGORY_SECTION_LABELS,
  SHOP_ITEM_CATEGORY_LABELS,
  SHOP_ITEM_EFFECT_LABELS,
  SUBWAY_DINO_COLOR_OPTIONS,
  type AdminShopItemDTO,
  type ShopItemCategory,
  type ShopItemEffectType,
  type SubwayDinoColorKey,
  type UserDTO,
} from '../../types';
import {
  STANDARD_SHOP_ICON_PRESETS,
  isCachedServerImageUrl,
  resolveShopItemIconUrl,
} from '../shop/shopItemIcons';
import { AdminCraftRecipesCard } from './AdminCraftRecipesCard';
import { AdminShopAnnouncementCard } from './AdminShopAnnouncementCard';

interface ItemDraft {
  name: string;
  description: string;
  category: ShopItemCategory;
  icon_key: string;
  icon_url: string;
  price: string;
  sell_price: string;
  daily_passive_bonus: string;
  max_per_user: string;
  stock_remaining: string;
  effect_type: ShopItemEffectType;
  target_item_id: string;
  effect_percent: string;
  effect_color: SubwayDinoColorKey;
}

type ToggleField =
  | 'is_active'
  | 'sellable'
  | 'tradable'
  | 'wall_mountable'
  | 'custom_wall_image'
  | 'eldoria_reward';

const SHOP_CATEGORIES: ShopItemCategory[] = ['pepega', 'collectible', 'consumable', 'cosmetic', 'boost'];

const MAX_SHOP_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_SHOP_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function extractImageFileFromClipboardData(clipboardData: DataTransfer | null): File | null {
  if (!clipboardData) return null;
  for (const item of Array.from(clipboardData.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  for (const file of Array.from(clipboardData.files ?? [])) {
    if (file.type.startsWith('image/')) {
      return file;
    }
  }
  return null;
}

function ShopImageUploadField({
  inputId,
  label,
  value,
  itemLabel,
  compact = false,
  onChange,
}: {
  inputId: string;
  label: string;
  value: string;
  itemLabel: string;
  compact?: boolean;
  onChange: (nextUrl: string) => void;
}) {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const isCachedUrl = isCachedServerImageUrl(value);

  const uploadFile = useCallback(
    async (file: File) => {
      if (file.type && !ALLOWED_SHOP_IMAGE_MIME_TYPES.has(file.type)) {
        notify('Поддерживаются только изображения PNG, JPEG, WebP, GIF или AVIF.', 'error');
        return;
      }
      if (file.size > MAX_SHOP_IMAGE_BYTES) {
        notify('Изображение превышает лимит 5 МБ.', 'error');
        return;
      }

      setIsUploading(true);
      try {
        const uploaded = await api.uploadAdminShopImage(file);
        onChange(uploaded.url);
        notify('Картинка загружена на сервер.', 'success');
      } catch (err) {
        notify(
          err instanceof ApiError ? err.detail : 'Не удалось загрузить изображение.',
          'error'
        );
      } finally {
        setIsUploading(false);
      }
    },
    [notify, onChange]
  );

  const handlePasteFromClipboardButton = async () => {
    if (isUploading) return;
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      notify('Нажмите Ctrl+V в поле ссылки, чтобы вставить картинку из буфера обмена.', 'info');
      return;
    }

    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageMime = item.types.find((type) => type.startsWith('image/'));
        if (imageMime) {
          const blob = await item.getType(imageMime);
          const ext = imageMime.split('/')[1] || 'png';
          const file = new File([blob], `clipboard-image.${ext}`, { type: imageMime });
          await uploadFile(file);
          return;
        }
      }
      notify('В буфере обмена не найдена картинка. Скопируйте изображение и повторите.', 'info');
    } catch {
      notify('Нажмите Ctrl+V в поле ссылки, чтобы вставить картинку из буфера обмена.', 'info');
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const file = extractImageFileFromClipboardData(event.clipboardData);
    if (file) {
      event.preventDefault();
      event.stopPropagation();
      void uploadFile(file);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = Array.from(event.dataTransfer.files ?? []).find((f) =>
      f.type.startsWith('image/')
    );
    if (file) {
      void uploadFile(file);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-lg transition-colors ${
        isDragging ? 'ring-2 ring-[#D4A853]/75 bg-[#D4A853]/8 p-1.5 -m-1.5' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <label
          htmlFor={inputId}
          className={`block font-medium text-[#9A968E] ${compact ? 'text-[11px]' : 'text-xs'}`}
        >
          {label}
        </label>
        {isCachedUrl && (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#22C55E] shrink-0">
            <HardDriveDownload className="w-3 h-3 shrink-0" />
            <span>На сервере</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          id={inputId}
          type="text"
          maxLength={500}
          placeholder="https://... или Ctrl+V / файл"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={handlePaste}
          className={`w-full min-w-0 px-3 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none ${
            compact ? 'py-1.5' : 'py-2'
          }`}
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void uploadFile(file);
              e.target.value = '';
            }
          }}
        />

        <button
          type="button"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
          title="Загрузить картинку с диска"
          aria-label={`Загрузить картинку с диска для ${itemLabel}`}
          className={`inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-white/15 bg-[#0B0B0E]/80 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853]/60 hover:text-[#D4A853] disabled:opacity-45 transition-colors shrink-0 cursor-pointer ${
            compact ? 'py-1.5' : 'py-2'
          }`}
        >
          {isUploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="hidden sm:inline">Файл</span>
        </button>

        <button
          type="button"
          disabled={isUploading}
          onClick={() => void handlePasteFromClipboardButton()}
          title="Вставить картинку из буфера обмена (или нажмите Ctrl+V)"
          aria-label={`Вставить картинку из буфера обмена для ${itemLabel}`}
          className={`inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-white/15 bg-[#0B0B0E]/80 text-xs font-medium text-[#9A968E] hover:border-[#D4A853]/60 hover:text-[#F5F3EE] disabled:opacity-45 transition-colors shrink-0 cursor-pointer ${
            compact ? 'py-1.5' : 'py-2'
          }`}
        >
          <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xl:inline">Буфер</span>
        </button>

        {value.trim().length > 0 && (
          <button
            type="button"
            disabled={isUploading}
            onClick={() => onChange('')}
            title="Сбросить картинку и использовать стандартную"
            aria-label={`Сбросить картинку для ${itemLabel}`}
            className={`p-2 rounded-lg border border-white/12 bg-[#0B0B0E]/80 text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-45 transition-colors shrink-0 cursor-pointer ${
              compact ? '' : 'py-2'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {!compact && (
        <p className="mt-1 text-[11px] text-[#68655F]">
          Загрузите файл с диска, перетащите сюда, вставьте из буфера обмена (Ctrl+V) или укажите
          ссылку https://... (до 5 МБ).
        </p>
      )}
    </div>
  );
}

const EFFECT_HELPER_TEXT: Record<ShopItemEffectType, string> = {
  none: 'Обычный предмет без особого эффекта.',
  passive_percent_total_income:
    'Прибавляет указанный процент от общего пассивного дохода всех пепег категории «Пепега» (при нескольких штуках проценты суммируются).',
  passive_add_per_total_item:
    'Прибавляет +1 Е/день за каждую пепегу категории «Пепега» в инвентаре (сама пепега тоже учитывается).',
  passive_copy_item_income:
    'Приносит совокупный пассивный доход выбранного вида пепег из категории «Пепега».',
  passive_double_item_income:
    'Умножает пассивный доход выбранной пепеги из категории «Пепега» на 2.',
  cosmetic_dino_nyan_cat:
    'Остаётся в инвентаре игрока — можно включать и отключать скин пиксельного Нянкэта с радужным следом в игре «Динозаврик».',
  cosmetic_subway_dino_color:
    'Остаётся в инвентаре игрока — позволяет включать, отключать и переключать выбранный цвет динозаврика в игре «Сабвей Дино».',
};

function PassiveMechanicFields({
  idPrefix,
  effectType,
  targetItemId,
  effectPercent,
  candidateItems,
  onChangeEffectType,
  onChangeTargetItemId,
  onChangeEffectPercent,
}: {
  idPrefix: string;
  effectType: ShopItemEffectType;
  targetItemId: string;
  effectPercent: string;
  candidateItems: AdminShopItemDTO[];
  onChangeEffectType: (next: ShopItemEffectType) => void;
  onChangeTargetItemId: (next: string) => void;
  onChangeEffectPercent: (next: string) => void;
}) {
  const needsTarget = isTargetedPassiveEffect(effectType);
  const needsPercent = isPercentPassiveEffect(effectType);
  const hasSecondaryField = needsTarget || needsPercent;

  return (
    <div className="rounded-xl border border-[#D4A853]/20 bg-[#0B0B0E]/55 p-3.5 space-y-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#D4A853]">
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        <span>Особая механика пассивного дохода</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className={hasSecondaryField ? 'md:col-span-7' : 'md:col-span-12'}>
          <label
            htmlFor={`${idPrefix}-effect-type`}
            className="block text-[11px] font-medium text-[#9A968E] mb-1"
          >
            Тип механики
          </label>
          <select
            id={`${idPrefix}-effect-type`}
            value={effectType}
            onChange={(e) => {
              const nextType = e.target.value as ShopItemEffectType;
              onChangeEffectType(nextType);
              if (isTargetedPassiveEffect(nextType) && !targetItemId && candidateItems.length > 0) {
                onChangeTargetItemId(candidateItems[0].id);
              }
              if (isPercentPassiveEffect(nextType) && !effectPercent.trim()) {
                onChangeEffectPercent('10');
              }
            }}
            className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/85 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
          >
            {PEPEGA_SHOP_EFFECT_TYPES.map((type) => (
              <option key={type} value={type} className="bg-[#141419]">
                {SHOP_ITEM_EFFECT_LABELS[type]}
              </option>
            ))}
          </select>
        </div>

        {needsPercent && (
          <div className="md:col-span-5">
            <label
              htmlFor={`${idPrefix}-effect-percent`}
              className="block text-[11px] font-medium text-[#9A968E] mb-1"
            >
              Прибавка к доходу (%) *
            </label>
            <div className="relative">
              <input
                id={`${idPrefix}-effect-percent`}
                type="number"
                min={0.1}
                max={1000}
                step="any"
                placeholder="Например, 15"
                value={effectPercent}
                onChange={(e) => onChangeEffectPercent(e.target.value)}
                className="w-full pl-3 pr-8 py-2 rounded-lg bg-[#0B0B0E]/85 border border-[#D4A853]/40 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:font-sans placeholder:text-xs placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-[#D4A853]"
              >
                %
              </span>
            </div>
          </div>
        )}

        {needsTarget && (
          <div className="md:col-span-5">
            <label
              htmlFor={`${idPrefix}-effect-target`}
              className="block text-[11px] font-medium text-[#9A968E] mb-1"
            >
              {effectType === 'passive_copy_item_income'
                ? 'Чей доход повторяет (пепега) *'
                : 'Чей доход умножает ×2 (пепега) *'}
            </label>
            <select
              id={`${idPrefix}-effect-target`}
              value={targetItemId}
              onChange={(e) => onChangeTargetItemId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/85 border border-[#D4A853]/40 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            >
              <option value="" className="bg-[#141419]">
                — Выберите пепегу —
              </option>
              {candidateItems.map((cand) => (
                <option key={cand.id} value={cand.id} className="bg-[#141419]">
                  {cand.name} (#{cand.id})
                </option>
              ))}
            </select>
            {candidateItems.length === 0 && (
              <p className="mt-1 text-[11px] text-[#FCA5A5]">
                Нет других предметов в категории «Пепега».
              </p>
            )}
          </div>
        )}
      </div>

      <p className="text-[11px] text-[#9A968E] leading-relaxed">
        {EFFECT_HELPER_TEXT[effectType]}
      </p>
    </div>
  );
}

function CosmeticEffectFields({
  idPrefix,
  effectType,
  effectColor,
  onChangeEffectType,
  onChangeEffectColor,
}: {
  idPrefix: string;
  effectType: ShopItemEffectType;
  effectColor: SubwayDinoColorKey;
  onChangeEffectType: (next: ShopItemEffectType) => void;
  onChangeEffectColor: (next: SubwayDinoColorKey) => void;
}) {
  const safeEffectType: ShopItemEffectType = isCosmeticEffect(effectType) ? effectType : 'none';
  const showColorPicker = isSubwayColorEffect(safeEffectType);

  return (
    <div className="rounded-xl border border-[#D4A853]/25 bg-[#0B0B0E]/55 p-3.5 space-y-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#D4A853]">
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        <span>Эффект оформления (скин / расцветка мини-игры)</span>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-cosmetic-effect`}
          className="block text-[11px] font-medium text-[#9A968E] mb-1"
        >
          Тип оформления
        </label>
        <select
          id={`${idPrefix}-cosmetic-effect`}
          value={safeEffectType}
          onChange={(e) => onChangeEffectType(e.target.value as ShopItemEffectType)}
          className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/85 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
        >
          {COSMETIC_SHOP_EFFECT_TYPES.map((type) => (
            <option key={type} value={type} className="bg-[#141419]">
              {SHOP_ITEM_EFFECT_LABELS[type]}
            </option>
          ))}
        </select>
      </div>

      {showColorPicker && (
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-[#9A968E]">
            Цвет динозаврика в «Сабвей Дино» *
          </span>
          <div
            role="radiogroup"
            aria-label="Выбор цвета динозаврика в Сабвей Дино"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            {SUBWAY_DINO_COLOR_OPTIONS.map((opt) => {
              const isSelected = effectColor === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onChangeEffectColor(opt.key)}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
                    isSelected
                      ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#F5F3EE]'
                      : 'border-white/10 bg-[#101015]/75 text-[#C4C0B7] hover:border-white/25 hover:text-[#F5F3EE]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full shrink-0 border border-white/25 shadow-sm"
                    style={{
                      background: `linear-gradient(135deg, ${opt.skinTop}, ${opt.skinMid} 65%, ${opt.skinDark})`,
                    }}
                  />
                  <span className="text-xs font-medium truncate flex-1">{opt.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-[11px] text-[#9A968E] leading-relaxed">
        {EFFECT_HELPER_TEXT[safeEffectType]}
      </p>
    </div>
  );
}

function AdminShopItemThumb({
  name,
  iconKey,
  iconUrl,
  dimmed = false,
  sizeClass = 'w-14 h-14',
}: {
  name: string;
  iconKey: string;
  iconUrl?: string | null;
  dimmed?: boolean;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = resolveShopItemIconUrl(iconKey, iconUrl);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`${sizeClass} rounded-lg overflow-hidden border border-white/12 bg-[#101015]/80 shrink-0 flex items-center justify-center`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name || 'Предмет'}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover ${dimmed ? 'opacity-50 grayscale' : ''}`}
        />
      ) : (
        <Package className="w-6 h-6 text-[#D4A853]/60" />
      )}
    </div>
  );
}

function StandardIconPicker({
  selectedIconKey,
  hasCustomUrl,
  onSelectPreset,
  compact = false,
}: {
  selectedIconKey: string;
  hasCustomUrl: boolean;
  onSelectPreset: (presetKey: string) => void;
  compact?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#9A968E]">
          Стандартные картинки (Пепеги и оформление)
        </span>
        {hasCustomUrl && (
          <span className="text-[11px] text-[#D4A853]">
            Сейчас используется ссылка — выберите вариант, чтобы переключиться
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Стандартные картинки предметов"
        className="grid grid-cols-4 sm:grid-cols-8 gap-2"
      >
        {STANDARD_SHOP_ICON_PRESETS.map((preset) => {
          const isSelected = !hasCustomUrl && selectedIconKey === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelectPreset(preset.key)}
              title={preset.label}
              className={`group flex flex-col items-center gap-1 rounded-lg border p-1.5 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
                isSelected
                  ? 'border-[#D4A853] bg-[#D4A853]/12 shadow-[0_0_16px_rgba(212,168,83,0.18)]'
                  : 'border-white/10 bg-[#0B0B0E]/60 hover:border-white/25 hover:bg-[#0B0B0E]/85'
              }`}
            >
              <div
                className={`relative w-full aspect-square ${
                  compact ? 'max-w-[52px]' : 'max-w-[64px]'
                } rounded-md overflow-hidden bg-[#101015]`}
              >
                <img
                  src={preset.src}
                  alt={preset.label}
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                />
                {isSelected && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#D4A853] text-[#0B0B0E] flex items-center justify-center shadow">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] leading-tight truncate max-w-full ${
                  isSelected ? 'text-[#D4A853] font-semibold' : 'text-[#9A968E] group-hover:text-[#F5F3EE]'
                }`}
              >
                {preset.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AdminSwitch({
  label,
  checked,
  disabled = false,
  activeTone = 'text-[#22C55E]',
  ariaLabel,
  onToggle,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  activeTone?: string;
  ariaLabel: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`text-xs font-medium whitespace-nowrap ${checked ? activeTone : 'text-[#9A968E]'}`}
      >
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
          checked
            ? 'border-[#D4A853] bg-[#D4A853]/85'
            : 'border-white/15 bg-[#0B0B0E]/80'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
            checked ? 'translate-x-5.5 bg-[#0B0B0E]' : 'translate-x-1 bg-[#9A968E]'
          }`}
        />
      </button>
    </div>
  );
}

function CreateShopItemModal({
  existingItems,
  isPending,
  onCancel,
  onCreate,
}: {
  existingItems: AdminShopItemDTO[];
  isPending: boolean;
  onCancel: () => void;
  onCreate: (payload: {
    id?: string;
    name: string;
    description: string;
    category: ShopItemCategory;
    icon_key: string;
    icon_url: string | null;
    price: number;
    sell_price: number;
    daily_passive_bonus: number;
    max_per_user: number | null;
    stock_remaining: number | null;
    is_active: boolean;
    sellable: boolean;
    tradable: boolean;
    wall_mountable: boolean;
    custom_wall_image: boolean;
    eldoria_reward: boolean;
    effect_type: ShopItemEffectType;
    effect_payload: Record<string, unknown>;
  }) => void;
}) {
  const { notify } = useToast();
  const pepegaCandidates = existingItems.filter((cand) => cand.category === 'pepega');
  const [name, setName] = useState('');
  const [customId, setCustomId] = useState('');
  const [category, setCategory] = useState<ShopItemCategory>('pepega');
  const [description, setDescription] = useState('');
  const [iconKey, setIconKey] = useState<string>('pepega_gold');
  const [iconUrl, setIconUrl] = useState('');
  const [price, setPrice] = useState('10');
  const [sellPrice, setSellPrice] = useState('5');
  const [passiveBonus, setPassiveBonus] = useState('0');
  const [maxPerUser, setMaxPerUser] = useState('');
  const [stockRemaining, setStockRemaining] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [sellable, setSellable] = useState(true);
  const [tradable, setTradable] = useState(true);
  const [wallMountable, setWallMountable] = useState(false);
  const [customWallImage, setCustomWallImage] = useState(false);
  const [eldoriaReward, setEldoriaReward] = useState(false);
  const [effectType, setEffectType] = useState<ShopItemEffectType>('none');
  const [targetItemId, setTargetItemId] = useState<string>(pepegaCandidates[0]?.id ?? '');
  const [effectPercent, setEffectPercent] = useState<string>('10');
  const [effectColor, setEffectColor] = useState<SubwayDinoColorKey>('emerald');

  const backdropClose = useBackdropClose(onCancel, isPending);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPending, onCancel]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedName = name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      notify('Название предмета должно содержать от 1 до 80 символов.', 'error');
      return;
    }

    const trimmedId = customId.trim();
    if (trimmedId && !/^[a-z0-9_-]{1,64}$/i.test(trimmedId)) {
      notify('ID предмета может содержать только латинские буквы, цифры, «_» и «-».', 'error');
      return;
    }

    const parsedPrice = Number(price);
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0 || parsedPrice > 1_000_000) {
      notify('Цена покупки должна быть целым числом от 0 до 1 000 000.', 'error');
      return;
    }

    const parsedSellPrice = Number(sellPrice);
    if (!Number.isInteger(parsedSellPrice) || parsedSellPrice < 0 || parsedSellPrice > 1_000_000) {
      notify('Цена продажи должна быть целым числом от 0 до 1 000 000.', 'error');
      return;
    }

    const parsedPassiveBonus = Number(passiveBonus);
    if (
      !Number.isInteger(parsedPassiveBonus) ||
      parsedPassiveBonus < 0 ||
      parsedPassiveBonus > 10_000
    ) {
      notify('Пассивный ежедневный бонус должен быть целым числом от 0 до 10 000.', 'error');
      return;
    }

    const trimmedLimit = maxPerUser.trim();
    let parsedLimit: number | null = null;
    if (trimmedLimit !== '') {
      const n = Number(trimmedLimit);
      if (!Number.isInteger(n) || n < 1 || n > 999) {
        notify('Лимит на пользователя должен быть целым числом от 1 до 999 или пустым.', 'error');
        return;
      }
      parsedLimit = n;
    }

    const trimmedStock = stockRemaining.trim();
    let parsedStock: number | null = null;
    if (trimmedStock !== '') {
      const n = Number(trimmedStock);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
        notify('Количество в магазине должно быть целым числом от 0 до 1 000 000 или пустым.', 'error');
        return;
      }
      parsedStock = n;
    }

    let effectiveEffectType: ShopItemEffectType = 'none';
    if (category === 'pepega' && isPepegaPassiveEffect(effectType)) {
      effectiveEffectType = effectType;
    } else if (category === 'cosmetic' && isCosmeticEffect(effectType)) {
      effectiveEffectType = effectType;
    }

    let parsedEffectPayload: Record<string, unknown> = {};
    if (isTargetedPassiveEffect(effectiveEffectType)) {
      if (!targetItemId.trim()) {
        notify('Выберите целевую пепегу для выбранной механики.', 'error');
        return;
      }
      parsedEffectPayload = { target_item_id: targetItemId.trim() };
    } else if (isPercentPassiveEffect(effectiveEffectType)) {
      const parsedPercent = Number(effectPercent.replace(',', '.'));
      if (!Number.isFinite(parsedPercent) || parsedPercent < 0.1 || parsedPercent > 1000) {
        notify('Процент прибавки должен быть числом от 0.1 до 1000.', 'error');
        return;
      }
      parsedEffectPayload = { percent: Math.round(parsedPercent * 100) / 100 };
    } else if (isSubwayColorEffect(effectiveEffectType)) {
      parsedEffectPayload = { color_key: effectColor };
    }

    onCreate({
      ...(trimmedId ? { id: trimmedId } : {}),
      name: trimmedName,
      description: description.trim(),
      category,
      icon_key: iconKey,
      icon_url: iconUrl.trim() ? iconUrl.trim() : null,
      price: parsedPrice,
      sell_price: parsedSellPrice,
      daily_passive_bonus: parsedPassiveBonus,
      max_per_user: parsedLimit,
      stock_remaining: parsedStock,
      is_active: isActive,
      sellable,
      tradable,
      wall_mountable: category === 'collectible' ? wallMountable : false,
      custom_wall_image: category === 'collectible' && wallMountable ? customWallImage : false,
      eldoria_reward: eldoriaReward,
      effect_type: effectiveEffectType,
      effect_payload: parsedEffectPayload,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-shop-item-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
      {...backdropClose}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#141419]/92 backdrop-blur-xl shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Plus className="w-4 h-4 text-[#D4A853] shrink-0" />
            <h2
              id="create-shop-item-title"
              className="font-display text-xl font-semibold text-[#F5F3EE]"
            >
              Новый предмет в магазине
            </h2>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={onCancel}
            aria-label="Закрыть форму создания предмета"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          onPaste={(event) => {
            if (event.defaultPrevented) return;
            const file = extractImageFileFromClipboardData(event.clipboardData);
            if (!file) return;
            event.preventDefault();
            if (file.type && !ALLOWED_SHOP_IMAGE_MIME_TYPES.has(file.type)) {
              notify('Поддерживаются только изображения PNG, JPEG, WebP, GIF или AVIF.', 'error');
              return;
            }
            if (file.size > MAX_SHOP_IMAGE_BYTES) {
              notify('Изображение превышает лимит 5 МБ.', 'error');
              return;
            }
            api
              .uploadAdminShopImage(file)
              .then((uploaded) => {
                setIconUrl(uploaded.url);
                notify('Картинка из буфера обмена загружена на сервер.', 'success');
              })
              .catch((err) => {
                notify(
                  err instanceof ApiError ? err.detail : 'Не удалось загрузить изображение.',
                  'error'
                );
              });
          }}
        >
          <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
            {/* Live preview row */}
            <div className="flex items-center gap-4 rounded-xl border border-white/[0.08] bg-[#0B0B0E]/60 p-3.5">
              <AdminShopItemThumb
                name={name.trim() || 'Новый предмет'}
                iconKey={iconKey}
                iconUrl={iconUrl.trim() || null}
                dimmed={!isActive}
                sizeClass="w-16 h-16"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
                  {SHOP_ITEM_CATEGORY_LABELS[category]}
                </p>
                <p className="mt-0.5 font-display text-lg font-semibold text-[#F5F3EE] truncate">
                  {name.trim() || 'Название предмета'}
                </p>
                <p className="mt-0.5 text-xs text-[#9A968E] line-clamp-1">
                  {description.trim() || 'Описание пока не указано'}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="block text-[11px] text-[#9A968E]">Цена</span>
                <span className="font-mono text-base font-semibold tabular-nums text-[#D4A853]">
                  {(Number(price) || 0).toLocaleString('ru-RU')} Е
                </span>
              </div>
            </div>

            {/* Name + Category */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-7">
                <label
                  htmlFor="new-item-name"
                  className="block text-xs font-medium text-[#9A968E] mb-1.5"
                >
                  Название предмета *
                </label>
                <input
                  id="new-item-name"
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Например: Золотая Пепега"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-5">
                <label
                  htmlFor="new-item-category"
                  className="block text-xs font-medium text-[#9A968E] mb-1.5"
                >
                  Категория
                </label>
                <select
                  id="new-item-category"
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as ShopItemCategory;
                    setCategory(nextCat);
                    if (nextCat === 'pepega') {
                      if (!isPepegaPassiveEffect(effectType)) {
                        setEffectType('none');
                      }
                    } else if (nextCat === 'cosmetic') {
                      if (!isCosmeticEffect(effectType)) {
                        setEffectType('cosmetic_subway_dino_color');
                        if (!iconUrl.trim()) {
                          const opt = getSubwayDinoColorOption(effectColor);
                          if (opt) setIconKey(opt.iconKey);
                        }
                      }
                    } else {
                      setEffectType('none');
                      setTargetItemId('');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                >
                  {SHOP_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} className="bg-[#141419]">
                      {SHOP_ITEM_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Standard Pepega icon presets */}
            <StandardIconPicker
              selectedIconKey={iconKey}
              hasCustomUrl={iconUrl.trim().length > 0}
              onSelectPreset={(presetKey) => {
                setIconKey(presetKey);
                setIconUrl('');
              }}
            />

            {/* Description */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="new-item-description"
                  className="block text-xs font-medium text-[#9A968E]"
                >
                  Описание предмета
                </label>
                <span className="font-mono text-[11px] tabular-nums text-[#68655F]">
                  {description.length}/500
                </span>
              </div>
              <textarea
                id="new-item-description"
                rows={3}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Расскажите о предмете — текст отобразится в витрине и инвентаре"
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
              />
            </div>

            {/* Custom Image Upload / URL (server-cached) + Optional Custom ID */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-7">
                <ShopImageUploadField
                  inputId="new-item-icon-url"
                  label="Своя картинка (файл, буфер Ctrl+V или ссылка)"
                  value={iconUrl}
                  itemLabel={name.trim() || 'нового предмета'}
                  onChange={setIconUrl}
                />
              </div>

              <div className="sm:col-span-5">
                <label
                  htmlFor="new-item-id"
                  className="block text-xs font-medium text-[#9A968E] mb-1.5"
                >
                  ID предмета (необязательно)
                </label>
                <input
                  id="new-item-id"
                  type="text"
                  maxLength={64}
                  value={customId}
                  onChange={(e) => setCustomId(e.target.value)}
                  placeholder="Создастся автоматически"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 font-mono text-sm text-[#F5F3EE] placeholder:font-sans placeholder:text-xs placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                />
              </div>
            </div>

            {/* Economy numbers */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              <div>
                <label
                  htmlFor="new-item-price"
                  className="block text-[11px] font-medium text-[#9A968E] mb-1"
                >
                  Цена покупки (Е)
                </label>
                <input
                  id="new-item-price"
                  type="number"
                  min={0}
                  max={1000000}
                  step={1}
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-item-sell-price"
                  className="block text-[11px] font-medium text-[#9A968E] mb-1"
                >
                  Цена продажи (Е)
                </label>
                <input
                  id="new-item-sell-price"
                  type="number"
                  min={0}
                  max={1000000}
                  step={1}
                  required
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-item-passive"
                  className="block text-[11px] font-medium text-[#9A968E] mb-1"
                >
                  Пассивный бонус (Е/д)
                </label>
                <input
                  id="new-item-passive"
                  type="number"
                  min={0}
                  max={10000}
                  step={1}
                  required
                  value={passiveBonus}
                  onChange={(e) => setPassiveBonus(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 font-mono text-sm tabular-nums text-[#22C55E] focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-item-limit"
                  className="block text-[11px] font-medium text-[#9A968E] mb-1"
                >
                  Лимит / игрок
                </label>
                <input
                  id="new-item-limit"
                  type="number"
                  min={1}
                  max={999}
                  step={1}
                  placeholder="Без лимита"
                  value={maxPerUser}
                  onChange={(e) => setMaxPerUser(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:font-sans placeholder:text-xs placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-item-stock"
                  className="block text-[11px] font-medium text-[#9A968E] mb-1"
                >
                  Кол-во в магазине
                </label>
                <input
                  id="new-item-stock"
                  type="number"
                  min={0}
                  max={1000000}
                  step={1}
                  placeholder="Без лимита"
                  value={stockRemaining}
                  onChange={(e) => setStockRemaining(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:font-sans placeholder:text-xs placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                />
              </div>
            </div>

            {/* Category-specific mechanics: passive income for 'pepega', active skin/color for 'cosmetic' */}
            {category === 'pepega' ? (
              <PassiveMechanicFields
                idPrefix="new-item"
                effectType={isPepegaPassiveEffect(effectType) ? effectType : 'none'}
                targetItemId={targetItemId}
                effectPercent={effectPercent}
                candidateItems={pepegaCandidates}
                onChangeEffectType={setEffectType}
                onChangeTargetItemId={setTargetItemId}
                onChangeEffectPercent={setEffectPercent}
              />
            ) : category === 'cosmetic' ? (
              <CosmeticEffectFields
                idPrefix="new-item"
                effectType={effectType}
                effectColor={effectColor}
                onChangeEffectType={(nextType) => {
                  setEffectType(nextType);
                  if (!iconUrl.trim()) {
                    if (nextType === 'cosmetic_dino_nyan_cat') {
                      setIconKey('consumable_nyan_cat');
                    } else if (nextType === 'cosmetic_subway_dino_color') {
                      const opt = getSubwayDinoColorOption(effectColor);
                      if (opt) setIconKey(opt.iconKey);
                    }
                  }
                }}
                onChangeEffectColor={(nextColor) => {
                  setEffectColor(nextColor);
                  if (!iconUrl.trim()) {
                    const opt = getSubwayDinoColorOption(nextColor);
                    if (opt) setIconKey(opt.iconKey);
                  }
                }}
              />
            ) : (
              <p className="text-[11px] text-[#68655F]">
                Особые механики пассивного дохода доступны для категории «Пепега», а скины и
                расцветки мини-игр — для категории «Оформление».
              </p>
            )}

            {/* Switches */}
            <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center gap-x-6 gap-y-3">
              <AdminSwitch
                label={isActive ? 'В магазине' : 'Скрыт'}
                checked={isActive}
                ariaLabel="Показывать новый предмет в магазине"
                onToggle={() => setIsActive((v) => !v)}
              />
              <AdminSwitch
                label={sellable ? 'Продажа вкл.' : 'Продажа выкл.'}
                checked={sellable}
                activeTone="text-[#D4A853]"
                ariaLabel="Разрешить продажу нового предмета из инвентаря"
                onToggle={() => setSellable((v) => !v)}
              />
              <AdminSwitch
                label={tradable ? 'Обмен вкл.' : 'Обмен выкл.'}
                checked={tradable}
                activeTone="text-[#D4A853]"
                ariaLabel="Разрешить обмен нового предмета между игроками"
                onToggle={() => setTradable((v) => !v)}
              />
              {category === 'collectible' && (
                <>
                  <AdminSwitch
                    label={wallMountable ? 'На стену в Берлоге' : 'Не вешается на стену'}
                    checked={wallMountable}
                    activeTone="text-[#D4A853]"
                    ariaLabel="Разрешить вешать предмет на стену в Берлоге"
                    onToggle={() =>
                      setWallMountable((v) => {
                        const next = !v;
                        if (!next) setCustomWallImage(false);
                        return next;
                      })
                    }
                  />
                  {wallMountable && (
                    <AdminSwitch
                      label={customWallImage ? 'Перевёртыш (своя картинка)' : 'Стандартная картинка'}
                      checked={customWallImage}
                      activeTone="text-[#D4A853]"
                      ariaLabel="Разрешить игрокам загружать свою картинку в Берлоге"
                      onToggle={() => setCustomWallImage((v) => !v)}
                    />
                  )}
                </>
              )}
              <AdminSwitch
                label={eldoriaReward ? 'Награда в Элдории' : 'Не награда в Элдории'}
                checked={eldoriaReward}
                activeTone="text-[#4ADE80]"
                ariaLabel="Сделать предмет доступным для выдачи в награду за квесты Элдории"
                onToggle={() => setEldoriaReward((v) => !v)}
              />
            </div>
          </div>

          <div className="px-5 py-4 border-t border-white/[0.08] bg-[#0B0B0E]/45 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isPending}
              onClick={onCancel}
              className="px-4 py-2 rounded-lg border border-white/12 text-sm font-medium text-[#9A968E] hover:text-[#F5F3EE] hover:border-white/25 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isPending || !name.trim()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{isPending ? 'Сохранение...' : 'Создать предмет'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function GrantShopItemModal({
  items,
  initialItemId,
  users,
  usersLoading,
  usersError,
  isPending,
  onCancel,
  onGrant,
}: {
  items: AdminShopItemDTO[];
  initialItemId: string | null;
  users: UserDTO[];
  usersLoading: boolean;
  usersError: boolean;
  isPending: boolean;
  onCancel: () => void;
  onGrant: (payload: { itemId: string; user_id: number; quantity: number }) => void;
}) {
  const { notify } = useToast();
  const backdropClose = useBackdropClose(onCancel, isPending);

  const activeUsers = useMemo(
    () =>
      [...users]
        .filter((u) => u.is_active)
        .sort((a, b) => a.username.localeCompare(b.username, 'ru', { sensitivity: 'base' })),
    [users]
  );

  const [selectedItemId, setSelectedItemId] = useState<string>(
    () => initialItemId ?? items[0]?.id ?? ''
  );
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('1');

  useEffect(() => {
    if (!selectedItemId && items.length > 0) {
      setSelectedItemId(initialItemId ?? items[0].id);
    }
  }, [initialItemId, items, selectedItemId]);

  useEffect(() => {
    if (!selectedUserId && activeUsers.length > 0) {
      setSelectedUserId(String(activeUsers[0].id));
    }
  }, [activeUsers, selectedUserId]);

  const selectedItem = items.find((i) => i.id === selectedItemId) ?? null;

  useEffect(() => {
    if (selectedItem && !selectedItem.stackable) {
      setQuantity('1');
    }
  }, [selectedItem]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPending, onCancel]);

  const groupedOptions = useMemo(() => {
    const map = new Map<ShopItemCategory, AdminShopItemDTO[]>();
    for (const item of items) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return SHOP_CATEGORIES.map((category) => ({
      category,
      label: SHOP_CATEGORY_SECTION_LABELS[category],
      items: map.get(category) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [items]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) {
      notify('Выберите предмет для выдачи.', 'error');
      return;
    }
    const parsedUserId = Number(selectedUserId);
    if (!Number.isInteger(parsedUserId) || parsedUserId <= 0) {
      notify('Выберите пользователя.', 'error');
      return;
    }
    const parsedQuantity = selectedItem.stackable ? Number(quantity) : 1;
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > 99) {
      notify('Количество должно быть целым числом от 1 до 99.', 'error');
      return;
    }
    onGrant({
      itemId: selectedItem.id,
      user_id: parsedUserId,
      quantity: parsedQuantity,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      {...backdropClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="grant-shop-item-title"
        className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#141419] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Gift className="w-5 h-5 text-[#D4A853] shrink-0" />
            <h3
              id="grant-shop-item-title"
              className="font-display text-lg font-semibold text-[#F5F3EE] truncate"
            >
              Выдать предмет игроку
            </h3>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={onCancel}
            aria-label="Закрыть окно выдачи"
            className="p-1.5 rounded-lg text-[#9A968E] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {selectedItem && (
            <div className="flex items-center gap-3.5 rounded-xl border border-white/[0.08] bg-[#0B0B0E]/60 p-3">
              <AdminShopItemThumb
                name={selectedItem.name}
                iconKey={selectedItem.icon_key}
                iconUrl={selectedItem.icon_url ?? null}
                dimmed={!selectedItem.is_active}
                sizeClass="w-12 h-12"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-wider text-[#9A968E]">
                  {SHOP_ITEM_CATEGORY_LABELS[selectedItem.category] ?? 'Предмет'}
                  {!selectedItem.is_active ? ' · скрыт в магазине' : ''}
                </p>
                <p className="font-display text-base font-semibold text-[#F5F3EE] truncate">
                  {selectedItem.name}
                </p>
              </div>
              <span className="font-mono text-[11px] text-[#68655F] shrink-0">
                #{selectedItem.id}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="grant-item-select"
              className="block text-xs font-medium text-[#9A968E] mb-1.5"
            >
              Предмет
            </label>
            <select
              id="grant-item-select"
              value={selectedItemId}
              onChange={(e) => setSelectedItemId(e.target.value)}
              disabled={isPending || items.length === 0}
              className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
            >
              {groupedOptions.map((group) => (
                <optgroup key={group.category} label={group.label} className="bg-[#141419]">
                  {group.items.map((item) => (
                    <option key={item.id} value={item.id} className="bg-[#141419]">
                      {item.name} ({item.is_active ? 'в магазине' : 'скрыт'})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-8">
              <label
                htmlFor="grant-user-select"
                className="block text-xs font-medium text-[#9A968E] mb-1.5"
              >
                Пользователь
              </label>
              {usersLoading ? (
                <div className="px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-xs text-[#9A968E] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Загрузка пользователей...</span>
                </div>
              ) : usersError ? (
                <div className="px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-[#FCA5A5]/30 text-xs text-[#FCA5A5]">
                  Не удалось загрузить список пользователей.
                </div>
              ) : (
                <select
                  id="grant-user-select"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  disabled={isPending || activeUsers.length === 0}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                >
                  {activeUsers.length === 0 ? (
                    <option value="">Нет активных пользователей</option>
                  ) : (
                    activeUsers.map((user) => (
                      <option key={user.id} value={user.id} className="bg-[#141419]">
                        {user.username}
                        {user.role === 'admin'
                          ? ' (админ)'
                          : user.role === 'premium'
                            ? ' (премиум)'
                            : ''}
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="grant-quantity-input"
                className="block text-xs font-medium text-[#9A968E] mb-1.5"
              >
                Количество
              </label>
              <input
                id="grant-quantity-input"
                type="number"
                min={1}
                max={selectedItem && !selectedItem.stackable ? 1 : 99}
                step={1}
                value={selectedItem && !selectedItem.stackable ? '1' : quantity}
                disabled={isPending || Boolean(selectedItem && !selectedItem.stackable)}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/15 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-[#9A968E]">
            Предмет попадёт напрямую в инвентарь игрока без списания Е-коинов, без уменьшения
            остатка в магазине и в обход лимита покупок.
            {selectedItem && !selectedItem.stackable
              ? ' Этот предмет не складывается в стопку (не более 1 шт. у игрока).'
              : ''}
          </p>

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-white/[0.08]">
            <button
              type="button"
              disabled={isPending}
              onClick={onCancel}
              className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-[#D1CEC7] hover:bg-white/[0.05] transition-colors cursor-pointer disabled:opacity-50"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={
                isPending ||
                !selectedItem ||
                !selectedUserId ||
                usersLoading ||
                usersError ||
                activeUsers.length === 0
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] disabled:opacity-50 text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Gift className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isPending ? 'Выдача...' : 'Выдать в инвентарь'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminShopPanel() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, ItemDraft>>({});
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [grantModalItemId, setGrantModalItemId] = useState<string | null | undefined>(undefined);
  const [expandedCategories, setExpandedCategories] = useState<Set<ShopItemCategory>>(
    () => new Set()
  );

  const itemsQuery = useQuery({
    queryKey: ['admin-shop-items'],
    queryFn: api.listAdminShopItems,
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: api.listAdminUsers,
    enabled: grantModalItemId !== undefined,
  });

  const invalidateAllShopQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-shop-items'] });
    queryClient.invalidateQueries({ queryKey: ['shop-items'] });
    queryClient.invalidateQueries({ queryKey: ['shop-inventory'] });
    queryClient.invalidateQueries({ queryKey: ['shop-inventory-users'] });
    queryClient.invalidateQueries({ queryKey: ['shop-user-inventory'] });
    queryClient.invalidateQueries({ queryKey: ['shop-craft-recipes'] });
    queryClient.invalidateQueries({ queryKey: ['admin-shop-craft-recipes'] });
    queryClient.invalidateQueries({ queryKey: ['minigame-cosmetics'] });
    queryClient.invalidateQueries({ queryKey: ['shop-trades'] });
    queryClient.invalidateQueries({ queryKey: ['shop-passive-bonus'] });
    queryClient.invalidateQueries({ queryKey: ['shop-trade-partners'] });
    queryClient.invalidateQueries({ queryKey: ['den-state'] });
    queryClient.invalidateQueries({ queryKey: ['admin-idle-rpg-quests'] });
    queryClient.invalidateQueries({ queryKey: ['idle-rpg-state'] });
  };

  const createMutation = useMutation({
    mutationFn: api.createAdminShopItem,
    onSuccess: (created) => {
      setCreateModalOpen(false);
      setExpandedCategories((prev) => {
        const next = new Set(prev);
        next.add(created.category);
        return next;
      });
      invalidateAllShopQueries();
      notify(`Предмет «${created.name}» добавлен в магазин.`, 'success');
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось создать предмет магазина.',
        'error'
      );
    },
  });

  const grantMutation = useMutation({
    mutationFn: ({
      itemId,
      user_id,
      quantity,
    }: {
      itemId: string;
      user_id: number;
      quantity: number;
    }) => api.grantAdminShopItem(itemId, { user_id, quantity }),
    onSuccess: (result) => {
      setGrantModalItemId(undefined);
      invalidateAllShopQueries();
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      notify(
        `Игроку «${result.user.username}» выдано: ${result.item.name} ×${result.granted_quantity} (в инвентаре: ${result.owned_quantity}).`,
        'success'
      );
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось выдать предмет игроку.',
        'error'
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      itemId,
      updates,
    }: {
      itemId: string;
      updates: {
        name?: string;
        description?: string;
        category?: ShopItemCategory;
        icon_key?: string;
        icon_url?: string | null;
        is_active?: boolean;
        price?: number;
        max_per_user?: number | null;
        stock_remaining?: number | null;
        sellable?: boolean;
        sell_price?: number;
        daily_passive_bonus?: number;
        tradable?: boolean;
        wall_mountable?: boolean;
        custom_wall_image?: boolean;
        eldoria_reward?: boolean;
        effect_type?: ShopItemEffectType;
        effect_payload?: Record<string, unknown>;
      };
    }) => api.updateAdminShopItem(itemId, updates),
    onSuccess: (updated, variables) => {
      invalidateAllShopQueries();

      const u = variables.updates;
      const isOnlyToggle =
        u.name === undefined &&
        u.description === undefined &&
        u.category === undefined &&
        u.icon_key === undefined &&
        u.icon_url === undefined &&
        u.price === undefined &&
        u.sell_price === undefined &&
        u.daily_passive_bonus === undefined &&
        u.max_per_user === undefined &&
        u.stock_remaining === undefined &&
        u.effect_type === undefined &&
        u.effect_payload === undefined;

      if (isOnlyToggle && u.is_active !== undefined) {
        notify(
          updated.is_active
            ? `Предмет «${updated.name}» возвращён в продажу.`
            : `Предмет «${updated.name}» снят с продажи в магазине.`,
          'success'
        );
      } else if (isOnlyToggle && u.sellable !== undefined) {
        notify(
          updated.sellable
            ? `Продажа из инвентаря для «${updated.name}» включена.`
            : `Продажа из инвентаря для «${updated.name}» отключена.`,
          'success'
        );
      } else if (isOnlyToggle && u.tradable !== undefined) {
        notify(
          updated.tradable
            ? `Обмен предметом «${updated.name}» между игроками включён.`
            : `Обмен предметом «${updated.name}» между игроками отключён.`,
          'success'
        );
      } else if (isOnlyToggle && u.wall_mountable !== undefined) {
        notify(
          updated.wall_mountable
            ? `Предмет «${updated.name}» теперь можно повесить на стену в Берлоге.`
            : `Предмет «${updated.name}» больше нельзя вешать на стену в Берлоге.`,
          'success'
        );
      } else if (isOnlyToggle && u.custom_wall_image !== undefined) {
        notify(
          updated.custom_wall_image
            ? `Для «${updated.name}» включена загрузка своей картинки в Берлоге.`
            : `Для «${updated.name}» отключена загрузка своей картинки в Берлоге.`,
          'success'
        );
      } else if (isOnlyToggle && u.eldoria_reward !== undefined) {
        notify(
          updated.eldoria_reward
            ? `Предмет «${updated.name}» теперь доступен как награда за квесты Элдории.`
            : `Предмет «${updated.name}» убран из списка наград Элдории.`,
          'success'
        );
      } else {
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[updated.id];
          return next;
        });
        notify(`Настройки предмета «${updated.name}» сохранены.`, 'success');
      }
    },
    onError: (err) => {
      notify(
        err instanceof ApiError ? err.detail : 'Не удалось обновить предмет магазина.',
        'error'
      );
    },
    onSettled: () => {
      setSavingItemId(null);
      setTogglingKey(null);
    },
  });

  const items = itemsQuery.data ?? [];

  const getDraft = (item: AdminShopItemDTO): ItemDraft => {
    const existing = drafts[item.id];
    if (existing) return existing;
    return {
      name: item.name,
      description: item.description ?? '',
      category: item.category,
      icon_key: item.icon_key,
      icon_url: item.icon_url ?? '',
      price: String(item.price),
      sell_price: String(item.sell_price),
      daily_passive_bonus: String(item.daily_passive_bonus),
      max_per_user: item.max_per_user !== null ? String(item.max_per_user) : '',
      stock_remaining: item.stock_remaining !== null ? String(item.stock_remaining) : '',
      effect_type: item.effect_type ?? 'none',
      target_item_id: getEffectTargetItemId(item.effect_payload) ?? '',
      effect_percent: (() => {
        const pct = getEffectPercent(item.effect_payload);
        return pct !== null ? String(pct) : '';
      })(),
      effect_color: getEffectSubwayColor(item.effect_payload) ?? 'emerald',
    };
  };

  const setDraftFields = (item: AdminShopItemDTO, patch: Partial<ItemDraft>) => {
    const current = getDraft(item);
    setDrafts((prev) => ({
      ...prev,
      [item.id]: {
        ...current,
        ...patch,
      },
    }));
  };

  const setDraftField = <K extends keyof ItemDraft>(
    item: AdminShopItemDTO,
    field: K,
    value: ItemDraft[K]
  ) => {
    setDraftFields(item, { [field]: value } as Partial<ItemDraft>);
  };

  const handleToggleBoolean = (item: AdminShopItemDTO, field: ToggleField) => {
    setTogglingKey(`${item.id}:${field}`);
    updateMutation.mutate({
      itemId: item.id,
      updates: { [field]: !item[field] },
    });
  };

  const handleSave = (item: AdminShopItemDTO) => {
    const draft = getDraft(item);

    const trimmedName = draft.name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 80) {
      notify('Название предмета должно содержать от 1 до 80 символов.', 'error');
      return;
    }

    if (draft.description.trim().length > 500) {
      notify('Описание предмета не должно превышать 500 символов.', 'error');
      return;
    }

    const parsedPrice = Number(draft.price);
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0 || parsedPrice > 1_000_000) {
      notify('Цена покупки должна быть целым числом от 0 до 1 000 000.', 'error');
      return;
    }

    const parsedSellPrice = Number(draft.sell_price);
    if (!Number.isInteger(parsedSellPrice) || parsedSellPrice < 0 || parsedSellPrice > 1_000_000) {
      notify('Цена продажи должна быть целым числом от 0 до 1 000 000.', 'error');
      return;
    }

    const parsedPassiveBonus = Number(draft.daily_passive_bonus);
    if (
      !Number.isInteger(parsedPassiveBonus) ||
      parsedPassiveBonus < 0 ||
      parsedPassiveBonus > 10_000
    ) {
      notify('Пассивный ежедневный бонус должен быть целым числом от 0 до 10 000.', 'error');
      return;
    }

    const trimmedLimit = draft.max_per_user.trim();
    let parsedLimit: number | null = null;
    if (trimmedLimit !== '') {
      const n = Number(trimmedLimit);
      if (!Number.isInteger(n) || n < 1 || n > 999) {
        notify('Лимит на пользователя должен быть целым числом от 1 до 999 или пустым.', 'error');
        return;
      }
      parsedLimit = n;
    }

    const trimmedStock = draft.stock_remaining.trim();
    let parsedStock: number | null = null;
    if (trimmedStock !== '') {
      const n = Number(trimmedStock);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
        notify('Количество в магазине должно быть целым числом от 0 до 1 000 000 или пустым.', 'error');
        return;
      }
      parsedStock = n;
    }

    let effectiveEffectType: ShopItemEffectType = 'none';
    if (draft.category === 'pepega' && isPepegaPassiveEffect(draft.effect_type)) {
      effectiveEffectType = draft.effect_type;
    } else if (draft.category === 'cosmetic' && isCosmeticEffect(draft.effect_type)) {
      effectiveEffectType = draft.effect_type;
    }

    let parsedEffectPayload: Record<string, unknown> = {};
    if (isTargetedPassiveEffect(effectiveEffectType)) {
      if (!draft.target_item_id.trim()) {
        notify('Выберите целевую пепегу для выбранной механики.', 'error');
        return;
      }
      parsedEffectPayload = { target_item_id: draft.target_item_id.trim() };
    } else if (isPercentPassiveEffect(effectiveEffectType)) {
      const parsedPercent = Number(draft.effect_percent.replace(',', '.'));
      if (!Number.isFinite(parsedPercent) || parsedPercent < 0.1 || parsedPercent > 1000) {
        notify('Процент прибавки должен быть числом от 0.1 до 1000.', 'error');
        return;
      }
      parsedEffectPayload = { percent: Math.round(parsedPercent * 100) / 100 };
    } else if (isSubwayColorEffect(effectiveEffectType)) {
      parsedEffectPayload = { color_key: draft.effect_color };
    }

    setSavingItemId(item.id);
    updateMutation.mutate({
      itemId: item.id,
      updates: {
        name: trimmedName,
        description: draft.description.trim(),
        category: draft.category,
        icon_key: draft.icon_key,
        icon_url: draft.icon_url.trim() ? draft.icon_url.trim() : null,
        price: parsedPrice,
        sell_price: parsedSellPrice,
        daily_passive_bonus: parsedPassiveBonus,
        max_per_user: parsedLimit,
        stock_remaining: parsedStock,
        effect_type: effectiveEffectType,
        effect_payload: parsedEffectPayload,
      },
    });
  };

  return (
    <section className="space-y-5" aria-label="Управление магазином">
      <div className="rounded-xl border border-white/15 bg-[#141419]/40 backdrop-blur-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F5F3EE] flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#D4A853] shrink-0" />
            <span>Управление магазином</span>
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#9A968E]">
            Создавайте новые предметы, выбирайте раскраски Пепеги или кэшируйте свои изображения на
            сервере, редактируйте описания, цены, пассивный доход, лимиты и обмен.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => setGrantModalItemId(null)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/12 hover:bg-[#D4A853]/22 disabled:opacity-45 disabled:cursor-not-allowed text-[#F5F3EE] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Gift className="w-4 h-4 text-[#D4A853] shrink-0" />
            <span>Выдать игроку</span>
          </button>

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Новый предмет</span>
          </button>
        </div>
      </div>

      <AdminShopAnnouncementCard surface="shop" />

      <AdminCraftRecipesCard items={items} />

      {itemsQuery.isLoading ? (
        <div className="p-8 rounded-xl border border-white/15 bg-[#141419]/40 backdrop-blur-md text-sm text-[#9A968E]">
          Загрузка предметов магазина...
        </div>
      ) : itemsQuery.isError ? (
        <div className="p-8 rounded-xl border border-white/15 bg-[#141419]/40 backdrop-blur-md text-sm text-[#FCA5A5]">
          Не удалось загрузить список предметов магазина.
        </div>
      ) : items.length === 0 ? (
        <div className="p-10 rounded-xl border border-white/15 bg-[#141419]/40 backdrop-blur-md text-center space-y-3">
          <p className="text-sm text-[#9A968E]">
            В магазине пока не зарегистрировано ни одного предмета.
          </p>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Создать первый предмет</span>
          </button>
        </div>
      ) : (() => {
        const groupedItems = SHOP_CATEGORIES.map((category) => ({
          category,
          label: SHOP_CATEGORY_SECTION_LABELS[category],
          items: items.filter((item) => item.category === category),
        })).filter((group) => group.items.length > 0);

        const knownCategories = new Set<ShopItemCategory>(SHOP_CATEGORIES);
        const uncategorized = items.filter((item) => !knownCategories.has(item.category));
        if (uncategorized.length > 0) {
          groupedItems.push({
            category: 'collectible',
            label: 'Прочие предметы',
            items: uncategorized,
          });
        }

        const allExpanded =
          groupedItems.length > 0 &&
          groupedItems.every((group) => expandedCategories.has(group.category));

        const toggleCategory = (category: ShopItemCategory) => {
          setExpandedCategories((prev) => {
            const next = new Set(prev);
            if (next.has(category)) {
              next.delete(category);
            } else {
              next.add(category);
            }
            return next;
          });
        };

        const checkItemHasChanges = (item: AdminShopItemDTO): boolean => {
          const draft = getDraft(item);
          const savedLimitStr = item.max_per_user !== null ? String(item.max_per_user) : '';
          const savedStockStr = item.stock_remaining !== null ? String(item.stock_remaining) : '';
          const savedIconUrl = item.icon_url ?? '';
          const savedTargetId = getEffectTargetItemId(item.effect_payload) ?? '';
          const savedPercent = getEffectPercent(item.effect_payload);
          const savedPercentStr = savedPercent !== null ? String(savedPercent) : '';
          const savedColor = getEffectSubwayColor(item.effect_payload) ?? 'emerald';
          return (
            draft.name.trim() !== item.name ||
            draft.description.trim() !== (item.description ?? '') ||
            draft.category !== item.category ||
            draft.icon_key !== item.icon_key ||
            draft.icon_url.trim() !== savedIconUrl ||
            draft.price !== String(item.price) ||
            draft.sell_price !== String(item.sell_price) ||
            draft.daily_passive_bonus !== String(item.daily_passive_bonus) ||
            draft.max_per_user.trim() !== savedLimitStr ||
            draft.stock_remaining.trim() !== savedStockStr ||
            draft.effect_type !== (item.effect_type ?? 'none') ||
            (isTargetedPassiveEffect(draft.effect_type) &&
              draft.target_item_id.trim() !== savedTargetId) ||
            (isPercentPassiveEffect(draft.effect_type) &&
              draft.effect_percent.trim() !== savedPercentStr) ||
            (isSubwayColorEffect(draft.effect_type) && draft.effect_color !== savedColor)
          );
        };

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-xs text-[#9A968E]">
                Категорий:{' '}
                <strong className="font-mono tabular-nums text-[#F5F3EE]">
                  {groupedItems.length}
                </strong>
                {' · '}
                Предметов:{' '}
                <strong className="font-mono tabular-nums text-[#F5F3EE]">{items.length}</strong>
              </p>
              <button
                type="button"
                onClick={() => {
                  if (allExpanded) {
                    setExpandedCategories(new Set());
                  } else {
                    setExpandedCategories(new Set(groupedItems.map((group) => group.category)));
                  }
                }}
                className="text-xs font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer"
              >
                {allExpanded ? 'Свернуть все' : 'Развернуть все'}
              </button>
            </div>

            {groupedItems.map((group) => {
              const isExpanded = expandedCategories.has(group.category);
              const activeCount = group.items.filter((i) => i.is_active).length;
              const hasDirtyItems = group.items.some((i) => checkItemHasChanges(i));

              return (
                <div
                  key={group.label}
                  className="rounded-xl border border-white/15 bg-[#141419]/45 backdrop-blur-md overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleCategory(group.category)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ChevronRight
                        className={`w-4 h-4 text-[#D4A853] shrink-0 transition-transform duration-150 ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                      />
                      <span className="font-display text-base sm:text-lg font-semibold text-[#F5F3EE] truncate">
                        {group.label}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-[#9A968E] shrink-0">
                        {group.items.length}
                      </span>
                      {hasDirtyItems && (
                        <span
                          title="В этой категории есть несохранённые изменения"
                          className="w-2 h-2 rounded-full bg-[#D4A853] shrink-0"
                        />
                      )}
                    </div>
                    <span className="text-xs text-[#9A968E] whitespace-nowrap shrink-0">
                      В магазине:{' '}
                      <strong className="font-mono tabular-nums text-[#F5F3EE]">
                        {activeCount}
                      </strong>
                      /{group.items.length}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-white/[0.08] divide-y divide-white/[0.08]">
                      {group.items.map((item) => {
                        const draft = getDraft(item);
                        const hasChanges = checkItemHasChanges(item);
                        const isSaving = savingItemId === item.id;

                        return (
                          <div key={item.id} className="p-5 space-y-5">
                {/* Row 1: Summary + 3 capability switches */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <AdminShopItemThumb
                      name={draft.name || item.name}
                      iconKey={draft.icon_key}
                      iconUrl={draft.icon_url.trim() || null}
                      dimmed={!item.is_active}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-[#F5F3EE] truncate">
                          {item.name}
                        </h3>
                        <span className="font-mono text-[11px] text-[#68655F]">#{item.id}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#9A968E]">
                        <span>{SHOP_ITEM_CATEGORY_LABELS[item.category] ?? 'Предмет'}</span>
                        {' · '}
                        <span>
                          Куплено:{' '}
                          <strong className="font-mono tabular-nums text-[#F5F3EE]">
                            {item.total_sold_units}
                          </strong>
                        </span>
                        {' · '}
                        <span>
                          У игроков:{' '}
                          <strong className="font-mono tabular-nums text-[#F5F3EE]">
                            {item.owners_count}
                          </strong>
                        </span>
                        {item.stock_remaining !== null && (
                          <>
                            {' · '}
                            <span>
                              Остаток:{' '}
                              <strong
                                className={`font-mono tabular-nums ${
                                  item.stock_remaining === 0 ? 'text-[#FCA5A5]' : 'text-[#D4A853]'
                                }`}
                              >
                                {item.stock_remaining === 0
                                  ? 'Распродано (0)'
                                  : `${item.stock_remaining} шт.`}
                              </strong>
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Switches: Store availability, Sellable, Tradable */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3 shrink-0">
                    <AdminSwitch
                      label={item.is_active ? 'В магазине' : 'Скрыт'}
                      checked={item.is_active}
                      disabled={togglingKey === `${item.id}:is_active`}
                      ariaLabel={`Наличие предмета ${item.name} в магазине`}
                      onToggle={() => handleToggleBoolean(item, 'is_active')}
                    />
                    <AdminSwitch
                      label={item.sellable ? 'Продажа вкл.' : 'Продажа выкл.'}
                      checked={item.sellable}
                      activeTone="text-[#D4A853]"
                      disabled={togglingKey === `${item.id}:sellable`}
                      ariaLabel={`Возможность продажи предмета ${item.name} из инвентаря`}
                      onToggle={() => handleToggleBoolean(item, 'sellable')}
                    />
                    <AdminSwitch
                      label={item.tradable ? 'Обмен вкл.' : 'Обмен выкл.'}
                      checked={item.tradable}
                      activeTone="text-[#D4A853]"
                      disabled={togglingKey === `${item.id}:tradable`}
                      ariaLabel={`Возможность обмена предметом ${item.name} между игроками`}
                      onToggle={() => handleToggleBoolean(item, 'tradable')}
                    />
                    {item.category === 'collectible' && (
                      <>
                        <AdminSwitch
                          label={item.wall_mountable ? 'На стену в Берлоге' : 'Не вешается'}
                          checked={Boolean(item.wall_mountable)}
                          activeTone="text-[#D4A853]"
                          disabled={togglingKey === `${item.id}:wall_mountable`}
                          ariaLabel={`Разрешить вешать предмет ${item.name} на стену в Берлоге`}
                          onToggle={() => handleToggleBoolean(item, 'wall_mountable')}
                        />
                        {item.wall_mountable && (
                          <AdminSwitch
                            label={item.custom_wall_image ? 'Перевёртыш' : 'Обычная картина'}
                            checked={Boolean(item.custom_wall_image)}
                            activeTone="text-[#D4A853]"
                            disabled={togglingKey === `${item.id}:custom_wall_image`}
                            ariaLabel={`Разрешить игрокам загружать свою картинку для ${item.name}`}
                            onToggle={() => handleToggleBoolean(item, 'custom_wall_image')}
                          />
                        )}
                      </>
                    )}
                    <AdminSwitch
                      label={item.eldoria_reward ? 'Награда в Элдории' : 'Не для Элдории'}
                      checked={Boolean(item.eldoria_reward)}
                      activeTone="text-[#4ADE80]"
                      disabled={togglingKey === `${item.id}:eldoria_reward`}
                      ariaLabel={`Доступность предмета ${item.name} в качестве награды в Элдории`}
                      onToggle={() => handleToggleBoolean(item, 'eldoria_reward')}
                    />
                  </div>
                </div>

                {/* Row 2: Editable name, category, image URL, preset icons & description */}
                <div className="pt-4 border-t border-white/[0.07] space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                    <div className="md:col-span-4">
                      <label
                        htmlFor={`shop-name-${item.id}`}
                        className="block text-[11px] font-medium text-[#9A968E] mb-1"
                      >
                        Название
                      </label>
                      <input
                        id={`shop-name-${item.id}`}
                        type="text"
                        maxLength={80}
                        value={draft.name}
                        onChange={(e) => setDraftField(item, 'name', e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/12 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label
                        htmlFor={`shop-category-${item.id}`}
                        className="block text-[11px] font-medium text-[#9A968E] mb-1"
                      >
                        Категория
                      </label>
                      <select
                        id={`shop-category-${item.id}`}
                        value={draft.category}
                        onChange={(e) => {
                          const nextCat = e.target.value as ShopItemCategory;
                          const keepEffect =
                            (nextCat === 'pepega' && isPepegaPassiveEffect(draft.effect_type)) ||
                            (nextCat === 'cosmetic' && isCosmeticEffect(draft.effect_type));
                          setDraftFields(item, {
                            category: nextCat,
                            ...(!keepEffect
                              ? { effect_type: 'none', target_item_id: '', effect_percent: '' }
                              : {}),
                          });
                        }}
                        className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/12 text-sm text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                      >
                        {SHOP_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat} className="bg-[#141419]">
                            {SHOP_ITEM_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-5">
                      <ShopImageUploadField
                        compact
                        inputId={`shop-icon-url-${item.id}`}
                        label="Своя картинка (файл, Ctrl+V или ссылка)"
                        value={draft.icon_url}
                        itemLabel={item.name}
                        onChange={(nextUrl) => setDraftField(item, 'icon_url', nextUrl)}
                      />
                    </div>
                  </div>

                  <StandardIconPicker
                    compact
                    selectedIconKey={draft.icon_key}
                    hasCustomUrl={draft.icon_url.trim().length > 0}
                    onSelectPreset={(presetKey) =>
                      setDraftFields(item, { icon_key: presetKey, icon_url: '' })
                    }
                  />

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor={`shop-description-${item.id}`}
                        className="block text-[11px] font-medium text-[#9A968E]"
                      >
                        Описание предмета
                      </label>
                      <span className="font-mono text-[11px] tabular-nums text-[#68655F]">
                        {draft.description.length}/500
                      </span>
                    </div>
                    <textarea
                      id={`shop-description-${item.id}`}
                      rows={2}
                      maxLength={500}
                      placeholder="Введите описание предмета — оно появится на карточке в магазине и в инвентаре"
                      value={draft.description}
                      onChange={(e) => setDraftField(item, 'description', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0B0E]/80 border border-white/12 text-sm text-[#F5F3EE] placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none resize-y"
                    />
                  </div>

                  {draft.category === 'pepega' ? (
                    <PassiveMechanicFields
                      idPrefix={`shop-${item.id}`}
                      effectType={isPepegaPassiveEffect(draft.effect_type) ? draft.effect_type : 'none'}
                      targetItemId={draft.target_item_id}
                      effectPercent={draft.effect_percent}
                      candidateItems={items.filter(
                        (cand) => cand.id !== item.id && cand.category === 'pepega'
                      )}
                      onChangeEffectType={(nextType) =>
                        setDraftFields(item, {
                          effect_type: nextType,
                          target_item_id: isTargetedPassiveEffect(nextType)
                            ? draft.target_item_id
                            : '',
                          effect_percent: isPercentPassiveEffect(nextType)
                            ? draft.effect_percent || '10'
                            : '',
                        })
                      }
                      onChangeTargetItemId={(nextTarget) =>
                        setDraftField(item, 'target_item_id', nextTarget)
                      }
                      onChangeEffectPercent={(nextPercent) =>
                        setDraftField(item, 'effect_percent', nextPercent)
                      }
                    />
                  ) : draft.category === 'cosmetic' ? (
                    <CosmeticEffectFields
                      idPrefix={`shop-${item.id}`}
                      effectType={draft.effect_type}
                      effectColor={draft.effect_color}
                      onChangeEffectType={(nextType) => {
                        const patch: Partial<ItemDraft> = { effect_type: nextType };
                        if (!draft.icon_url.trim()) {
                          if (nextType === 'cosmetic_dino_nyan_cat') {
                            patch.icon_key = 'consumable_nyan_cat';
                          } else if (nextType === 'cosmetic_subway_dino_color') {
                            const opt = getSubwayDinoColorOption(draft.effect_color);
                            if (opt) patch.icon_key = opt.iconKey;
                          }
                        }
                        setDraftFields(item, patch);
                      }}
                      onChangeEffectColor={(nextColor) => {
                        const patch: Partial<ItemDraft> = { effect_color: nextColor };
                        if (!draft.icon_url.trim()) {
                          const opt = getSubwayDinoColorOption(nextColor);
                          if (opt) patch.icon_key = opt.iconKey;
                        }
                        setDraftFields(item, patch);
                      }}
                    />
                  ) : (
                    <p className="text-[11px] text-[#68655F]">
                      Особые механики пассивного дохода доступны для категории «Пепега», а скины и
                      расцветки мини-игр — для категории «Оформление».
                    </p>
                  )}
                </div>

                {/* Row 3: Numeric economy controls + Save */}
                <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-end gap-3.5">
                  <div className="w-32">
                    <label
                      htmlFor={`shop-price-${item.id}`}
                      className="block text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      Цена покупки (Е)
                    </label>
                    <input
                      id={`shop-price-${item.id}`}
                      type="number"
                      min={0}
                      max={1000000}
                      step={1}
                      value={draft.price}
                      onChange={(e) => setDraftField(item, 'price', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div className="w-32">
                    <label
                      htmlFor={`shop-sell-price-${item.id}`}
                      className="block text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      Цена продажи (Е)
                    </label>
                    <input
                      id={`shop-sell-price-${item.id}`}
                      type="number"
                      min={0}
                      max={1000000}
                      step={1}
                      value={draft.sell_price}
                      onChange={(e) => setDraftField(item, 'sell_price', e.target.value)}
                      className={`w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/12 font-mono text-sm tabular-nums focus:border-[#D4A853] focus:outline-none ${
                        item.sellable ? 'text-[#F5F3EE]' : 'text-[#68655F]'
                      }`}
                    />
                  </div>

                  <div className="w-40">
                    <label
                      htmlFor={`shop-passive-${item.id}`}
                      className="block text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      Пассивный бонус (Е/д)
                    </label>
                    <input
                      id={`shop-passive-${item.id}`}
                      type="number"
                      min={0}
                      max={10000}
                      step={1}
                      value={draft.daily_passive_bonus}
                      onChange={(e) => setDraftField(item, 'daily_passive_bonus', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/12 font-mono text-sm tabular-nums text-[#22C55E] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div
                    className="w-32"
                    title="Общий лимит получения на игрока: учитывает покупки в магазине, крафт и награды за квесты в Элдории"
                  >
                    <label
                      htmlFor={`shop-limit-${item.id}`}
                      className="block text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      Лимит / игрок
                    </label>
                    <input
                      id={`shop-limit-${item.id}`}
                      type="number"
                      min={1}
                      max={999}
                      step={1}
                      placeholder="Без лимита"
                      value={draft.max_per_user}
                      onChange={(e) => setDraftField(item, 'max_per_user', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:font-sans placeholder:text-xs placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div className="w-36">
                    <label
                      htmlFor={`shop-stock-${item.id}`}
                      className="block text-[11px] font-medium text-[#9A968E] mb-1"
                    >
                      Кол-во в магазине
                    </label>
                    <input
                      id={`shop-stock-${item.id}`}
                      type="number"
                      min={0}
                      max={1000000}
                      step={1}
                      placeholder="Без лимита"
                      value={draft.stock_remaining}
                      onChange={(e) => setDraftField(item, 'stock_remaining', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0B0E]/80 border border-white/12 font-mono text-sm tabular-nums text-[#F5F3EE] placeholder:font-sans placeholder:text-xs placeholder:text-[#68655F] focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div className="ml-auto flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setGrantModalItemId(item.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#D4A853]/40 bg-[#D4A853]/10 hover:bg-[#D4A853]/20 text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Gift className="w-3.5 h-3.5 text-[#D4A853]" />
                      <span>Выдать</span>
                    </button>

                    <button
                      type="button"
                      disabled={!hasChanges || isSaving}
                      onClick={() => handleSave(item)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        hasChanges && !isSaving
                          ? 'bg-[#D4A853] hover:bg-[#E5BC6B] text-[#0B0B0E] cursor-pointer'
                          : 'bg-white/[0.05] text-[#68655F] border border-white/[0.08] cursor-not-allowed'
                      }`}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Сохранение...' : 'Сохранить'}</span>
                    </button>
                  </div>
                </div>
              </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

      {createModalOpen && (
        <CreateShopItemModal
          existingItems={items}
          isPending={createMutation.isPending}
          onCancel={() => setCreateModalOpen(false)}
          onCreate={(payload) => createMutation.mutate(payload)}
        />
      )}

      {grantModalItemId !== undefined && (
        <GrantShopItemModal
          items={items}
          initialItemId={grantModalItemId}
          users={usersQuery.data ?? []}
          usersLoading={usersQuery.isLoading}
          usersError={usersQuery.isError}
          isPending={grantMutation.isPending}
          onCancel={() => setGrantModalItemId(undefined)}
          onGrant={(payload) => grantMutation.mutate(payload)}
        />
      )}
    </section>
  );
}
