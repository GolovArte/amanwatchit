import pepegaIconUrl from '../../assets/images/pepega_frog_icon_1796899026366.jpg';
import pepegaGoldIconUrl from '../../assets/images/pepega_gold_icon_1796977283363.jpg';
import pepegaCrimsonIconUrl from '../../assets/images/pepega_crimson_icon_1796977284826.jpg';
import pepegaFrostIconUrl from '../../assets/images/pepega_frost_icon_1796977284871.jpg';
import pepegaAmethystIconUrl from '../../assets/images/pepega_amethyst_icon_1796977285890.jpg';
import pepegaShadowIconUrl from '../../assets/images/pepega_shadow_icon_1796977287376.jpg';
import pepegaSakuraIconUrl from '../../assets/images/pepega_sakura_icon_1796977287753.jpg';

export interface ShopIconPreset {
  key: string;
  label: string;
  src: string;
}

/**
 * Standard built-in shop item icons available for selection when creating or editing items.
 * Keeping image imports strictly in this client module ensures Vite bundles and hashes
 * assets for production builds while preventing `tsx` on the server from importing `.jpg` files.
 */
export const STANDARD_SHOP_ICON_PRESETS: readonly ShopIconPreset[] = [
  { key: 'pepega', label: 'Классическая', src: pepegaIconUrl },
  { key: 'pepega_gold', label: 'Золотая', src: pepegaGoldIconUrl },
  { key: 'pepega_crimson', label: 'Алая', src: pepegaCrimsonIconUrl },
  { key: 'pepega_frost', label: 'Ледяная', src: pepegaFrostIconUrl },
  { key: 'pepega_amethyst', label: 'Аметист', src: pepegaAmethystIconUrl },
  { key: 'pepega_shadow', label: 'Теневая', src: pepegaShadowIconUrl },
  { key: 'pepega_sakura', label: 'Сакура', src: pepegaSakuraIconUrl },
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
