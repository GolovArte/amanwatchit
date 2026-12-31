const pepegaIconUrl = '/src/assets/images/pepega_frog_icon_1796899026366.webp';
const pepegaGoldIconUrl = '/src/assets/images/pepega_gold_icon_1796977283363.webp';
const pepegaCrimsonIconUrl = '/src/assets/images/pepega_crimson_icon_1796977284826.webp';
const pepegaFrostIconUrl = '/src/assets/images/pepega_frost_icon_1796977284871.webp';
const pepegaAmethystIconUrl = '/src/assets/images/pepega_amethyst_icon_1796977285890.webp';
const pepegaShadowIconUrl = '/src/assets/images/pepega_shadow_icon_1796977287376.webp';
const pepegaSakuraIconUrl = '/src/assets/images/pepega_sakura_icon_1796977287753.webp';

import { SUBWAY_DINO_COLOR_OPTIONS } from '../../types';

export interface ShopIconPreset {
  key: string;
  label: string;
  src: string;
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const NYAN_CAT_ICON_URL = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" shape-rendering="crispEdges">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0E1535"/>
      <stop offset="100%" stop-color="#1E1B4B"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" fill="url(#bg)"/>
  <rect x="6" y="8" width="2" height="2" fill="#FDE68A"/>
  <rect x="18" y="12" width="2" height="2" fill="#FFF"/>
  <rect x="52" y="10" width="2" height="2" fill="#FFF"/>
  <rect x="10" y="50" width="2" height="2" fill="#FDE68A"/>
  <rect x="48" y="52" width="2" height="2" fill="#FFF"/>
  <!-- Rainbow Trail -->
  <rect x="0" y="20" width="26" height="4" fill="#FF3B30"/>
  <rect x="0" y="24" width="26" height="4" fill="#FF9500"/>
  <rect x="0" y="28" width="26" height="4" fill="#FFCC00"/>
  <rect x="0" y="32" width="26" height="4" fill="#34C759"/>
  <rect x="0" y="36" width="26" height="4" fill="#007AFF"/>
  <rect x="0" y="40" width="26" height="4" fill="#AF52DE"/>
  <!-- Tail -->
  <rect x="16" y="33" width="6" height="3" fill="#9CA3AF"/>
  <rect x="14" y="31" width="3" height="3" fill="#9CA3AF"/>
  <!-- Pop-Tart Crust & Frosting -->
  <rect x="20" y="19" width="26" height="24" fill="#111827"/>
  <rect x="21" y="20" width="24" height="22" fill="#F6D096"/>
  <rect x="23" y="22" width="20" height="18" fill="#FF9CE6"/>
  <!-- Sprinkles -->
  <rect x="25" y="24" width="2" height="2" fill="#EC4899"/>
  <rect x="31" y="25" width="2" height="2" fill="#DB2777"/>
  <rect x="37" y="24" width="2" height="2" fill="#EC4899"/>
  <rect x="27" y="31" width="2" height="2" fill="#DB2777"/>
  <rect x="34" y="33" width="2" height="2" fill="#EC4899"/>
  <rect x="25" y="36" width="2" height="2" fill="#EC4899"/>
  <!-- Paws -->
  <rect x="22" y="43" width="5" height="4" fill="#9CA3AF"/>
  <rect x="31" y="43" width="5" height="4" fill="#9CA3AF"/>
  <rect x="42" y="42" width="5" height="4" fill="#9CA3AF"/>
  <!-- Cat Head -->
  <rect x="40" y="21" width="4" height="5" fill="#9CA3AF"/>
  <rect x="52" y="21" width="4" height="5" fill="#9CA3AF"/>
  <rect x="41" y="23" width="2" height="2" fill="#FCA5A5"/>
  <rect x="53" y="23" width="2" height="2" fill="#FCA5A5"/>
  <rect x="39" y="25" width="18" height="15" fill="#111827"/>
  <rect x="40" y="26" width="16" height="13" fill="#9CA3AF"/>
  <!-- Eyes -->
  <rect x="43" y="30" width="3" height="3" fill="#111827"/>
  <rect x="43" y="30" width="1" height="1" fill="#FFF"/>
  <rect x="51" y="30" width="3" height="3" fill="#111827"/>
  <rect x="51" y="30" width="1" height="1" fill="#FFF"/>
  <!-- Cheeks & Smile -->
  <rect x="41" y="34" width="3" height="2" fill="#FDA4AF"/>
  <rect x="53" y="34" width="3" height="2" fill="#FDA4AF"/>
  <rect x="47" y="34" width="2" height="2" fill="#111827"/>
  <rect x="45" y="36" width="6" height="1" fill="#111827"/>
</svg>
`);

function buildSubwayDyeIconUri(
  top: string,
  mid: string,
  dark: string,
  ridge: string,
  belly: string
): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <radialGradient id="g" cx="50%" cy="42%" r="60%">
      <stop offset="0%" stop-color="${top}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#0B0B10"/>
    </radialGradient>
    <linearGradient id="liq" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${top}"/>
      <stop offset="55%" stop-color="${mid}"/>
      <stop offset="100%" stop-color="${dark}"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" fill="#0D0D14"/>
  <rect width="64" height="64" fill="url(#g)"/>
  <!-- Glowing Flask Silhouette -->
  <rect x="25" y="9" width="14" height="5" rx="2" fill="#D4A853"/>
  <rect x="27" y="14" width="10" height="8" fill="#1E202B" stroke="#E5E7EB" stroke-opacity="0.35" stroke-width="1.5"/>
  <path d="M26 22 L15 39 C12 44 15 54 23 54 L41 54 C49 54 52 44 49 39 L38 22 Z" fill="#151722" stroke="#F5F3EE" stroke-opacity="0.32" stroke-width="2"/>
  <!-- Liquid Fill -->
  <path d="M22 33 L17 41 C15 45 17 51 23 51 L41 51 C47 51 49 45 47 41 L42 33 Z" fill="url(#liq)"/>
  <!-- Dino Silhouette Emblem Inside Flask -->
  <g fill="${belly}" opacity="0.92">
    <rect x="31" y="36" width="9" height="6" rx="1.5"/>
    <rect x="28" y="40" width="8" height="7" rx="1.5"/>
    <rect x="24" y="43" width="5" height="3" rx="1"/>
    <rect x="29" y="46" width="2.5" height="4"/>
    <rect x="33.5" y="46" width="2.5" height="4"/>
  </g>
  <circle cx="37.5" cy="38.2" r="1.1" fill="${dark}"/>
  <!-- Dorsal Sparkles & Glass Highlight -->
  <path d="M21 36 L19 42" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round"/>
  <circle cx="48" cy="20" r="2.2" fill="${ridge}"/>
  <circle cx="15" cy="24" r="1.6" fill="${top}"/>
  <circle cx="51" cy="28" r="1.4" fill="#FFFFFF" opacity="0.7"/>
</svg>
`);
}

const CONSUMABLE_ICON_PRESETS: readonly ShopIconPreset[] = [
  { key: 'consumable_nyan_cat', label: 'Нянкэт', src: NYAN_CAT_ICON_URL },
  ...SUBWAY_DINO_COLOR_OPTIONS.map((opt) => ({
    key: opt.iconKey,
    label: `Краска: ${opt.label}`,
    src: buildSubwayDyeIconUri(opt.skinTop, opt.skinMid, opt.skinDark, opt.ridgeColor, opt.bellyColor),
  })),
];

/**
 * Standard built-in shop item icons available for selection when creating or editing items.
 * Keeping image imports strictly in this client module ensures Vite bundles and hashes
 * assets for production builds while preventing `tsx` on the server from importing `.jpg` files.
 */
const RPG_RELIC_ICON_PRESETS: readonly ShopIconPreset[] = [
  {
    key: 'rpg_relic_emblem',
    label: 'Печать Стража',
    src: svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
  <rect width="16" height="16" rx="2" fill="#121824"/>
  <rect x="3" y="2" width="10" height="2" fill="#D4A853"/>
  <rect x="2" y="4" width="12" height="5" fill="#3B82F6"/>
  <rect x="3" y="9" width="10" height="2" fill="#2563EB"/>
  <rect x="5" y="11" width="6" height="2" fill="#1D4ED8"/>
  <rect x="7" y="13" width="2" height="1" fill="#D4A853"/>
  <rect x="7" y="4" width="2" height="7" fill="#FDE68A"/>
  <rect x="5" y="6" width="6" height="2" fill="#FDE68A"/>
  <rect x="3" y="4" width="1" height="5" fill="#D4A853"/>
  <rect x="12" y="4" width="1" height="5" fill="#D4A853"/>
</svg>`),
  },
  {
    key: 'rpg_relic_amber',
    label: 'Янтарь Рощи',
    src: svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
  <rect width="16" height="16" rx="2" fill="#0F1D17"/>
  <rect x="7" y="2" width="2" height="2" fill="#FDE68A"/>
  <rect x="5" y="4" width="6" height="2" fill="#F59E0B"/>
  <rect x="4" y="6" width="8" height="4" fill="#D97706"/>
  <rect x="5" y="10" width="6" height="2" fill="#B45309"/>
  <rect x="7" y="12" width="2" height="2" fill="#92400E"/>
  <rect x="6" y="5" width="2" height="3" fill="#FEF3C7"/>
  <rect x="7" y="8" width="2" height="2" fill="#22C55E"/>
  <rect x="3" y="3" width="1" height="1" fill="#4ADE80"/>
  <rect x="12" y="11" width="1" height="1" fill="#4ADE80"/>
</svg>`),
  },
  {
    key: 'rpg_relic_crown',
    label: 'Обсидиановая корона',
    src: svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
  <rect width="16" height="16" rx="2" fill="#12121D"/>
  <rect x="2" y="5" width="2" height="5" fill="#334155"/>
  <rect x="7" y="3" width="2" height="7" fill="#475569"/>
  <rect x="12" y="5" width="2" height="5" fill="#334155"/>
  <rect x="2" y="10" width="12" height="3" fill="#1E293B"/>
  <rect x="4" y="7" width="3" height="3" fill="#334155"/>
  <rect x="9" y="7" width="3" height="3" fill="#334155"/>
  <rect x="7" y="6" width="2" height="2" fill="#38BDF8"/>
  <rect x="4" y="11" width="2" height="1" fill="#A855F7"/>
  <rect x="10" y="11" width="2" height="1" fill="#A855F7"/>
  <rect x="7" y="11" width="2" height="1" fill="#38BDF8"/>
</svg>`),
  },
  {
    key: 'rpg_relic_dragon_scale',
    label: 'Чешуя дракона',
    src: svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
  <rect width="16" height="16" rx="2" fill="#1C0E0D"/>
  <rect x="6" y="2" width="4" height="2" fill="#FBBF24"/>
  <rect x="4" y="4" width="8" height="3" fill="#EA580C"/>
  <rect x="3" y="7" width="10" height="4" fill="#DC2626"/>
  <rect x="4" y="11" width="8" height="2" fill="#991B1B"/>
  <rect x="6" y="13" width="4" height="1" fill="#7F1D1D"/>
  <rect x="6" y="5" width="2" height="4" fill="#FDE047"/>
  <rect x="8" y="8" width="2" height="2" fill="#FB923C"/>
  <rect x="2" y="3" width="1" height="1" fill="#FBBF24"/>
  <rect x="13" y="4" width="1" height="1" fill="#F97316"/>
</svg>`),
  },
  {
    key: 'collectible_shapeshifter_painting',
    label: 'Картина «Перевёртыш»',
    src: svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1E1828"/>
      <stop offset="50%" stop-color="#15121B"/>
      <stop offset="100%" stop-color="#221912"/>
    </linearGradient>
    <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F7DC94"/>
      <stop offset="45%" stop-color="#C89B42"/>
      <stop offset="100%" stop-color="#6B4B19"/>
    </linearGradient>
    <linearGradient id="canvas" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2C1D42"/>
      <stop offset="48%" stop-color="#1B2A4A"/>
      <stop offset="100%" stop-color="#2B1B2E"/>
    </linearGradient>
    <linearGradient id="prism" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FDE68A"/>
      <stop offset="50%" stop-color="#F472B6"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="8" fill="url(#bg)"/>
  <circle cx="32" cy="7" r="2.2" fill="#D4A853"/>
  <path d="M22 14 L32 8 L42 14" fill="none" stroke="#B68B3A" stroke-width="1.4" opacity="0.8"/>
  <rect x="10" y="13" width="44" height="40" rx="3" fill="url(#frame)"/>
  <rect x="14" y="17" width="36" height="32" rx="1.5" fill="#120E14"/>
  <rect x="16" y="19" width="32" height="28" rx="1" fill="url(#canvas)"/>
  <path d="M16 42 L25 32 L32 39 L39 29 L48 42 L48 47 L16 47 Z" fill="#13192D" opacity="0.85"/>
  <path d="M25 32 L32 39 L39 29 L48 42" fill="none" stroke="url(#prism)" stroke-width="1.6" stroke-linejoin="round" opacity="0.9"/>
  <circle cx="24" cy="26" r="3" fill="#FDE68A" opacity="0.9"/>
  <path d="M38 22 L39.2 25 L42.2 26.2 L39.2 27.4 L38 30.4 L36.8 27.4 L33.8 26.2 L36.8 25 Z" fill="#F7DC94"/>
  <circle cx="13" cy="16" r="1.1" fill="#FFF3CF" opacity="0.75"/>
  <circle cx="51" cy="16" r="1.1" fill="#FFF3CF" opacity="0.75"/>
  <circle cx="13" cy="50" r="1.1" fill="#FFF3CF" opacity="0.75"/>
  <circle cx="51" cy="50" r="1.1" fill="#FFF3CF" opacity="0.75"/>
</svg>`),
  },
];

export const STANDARD_SHOP_ICON_PRESETS: readonly ShopIconPreset[] = [
  { key: 'pepega', label: 'Классическая', src: pepegaIconUrl },
  { key: 'pepega_gold', label: 'Золотая', src: pepegaGoldIconUrl },
  { key: 'pepega_crimson', label: 'Алая', src: pepegaCrimsonIconUrl },
  { key: 'pepega_frost', label: 'Ледяная', src: pepegaFrostIconUrl },
  { key: 'pepega_amethyst', label: 'Аметист', src: pepegaAmethystIconUrl },
  { key: 'pepega_shadow', label: 'Теневая', src: pepegaShadowIconUrl },
  { key: 'pepega_sakura', label: 'Сакура', src: pepegaSakuraIconUrl },
  ...CONSUMABLE_ICON_PRESETS,
  ...RPG_RELIC_ICON_PRESETS,
];

const SHOP_ITEM_ICON_MAP: Record<string, string> = Object.fromEntries(
  STANDARD_SHOP_ICON_PRESETS.map((preset) => [preset.key, preset.src])
);

export const CACHED_SERVER_IMAGE_PREFIX = '/api/v1/shop/images/';

export function isCachedServerImageUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.trim().startsWith(CACHED_SERVER_IMAGE_PREFIX);
}

function isSafeExternalIconUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveShopItemIconUrl(
  iconKey: string,
  customIconUrl?: string | null
): string | null {
  if (customIconUrl && isSafeExternalIconUrl(customIconUrl)) {
    return customIconUrl.trim();
  }
  if (Object.prototype.hasOwnProperty.call(SHOP_ITEM_ICON_MAP, iconKey)) {
    return SHOP_ITEM_ICON_MAP[iconKey];
  }
  return null;
}
