import pepegaIconUrl from '../../assets/images/pepega_frog_icon_1796899026366.jpg';

/**
 * Client-only registry mapping `ShopItemDefinition.icon_key` to bundled image assets.
 *
 * Keeping image imports strictly in this client module ensures Vite bundles and hashes
 * assets for production builds while preventing `tsx` on the server from importing `.jpg` files.
 */
const SHOP_ITEM_ICON_MAP: Record<string, string> = {
  pepega: pepegaIconUrl,
};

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
  if (Object.prototype.hasOwnProperty.call(SHOP_ITEM_ICON_MAP, iconKey)) {
    return SHOP_ITEM_ICON_MAP[iconKey];
  }
  if (customIconUrl && isSafeExternalIconUrl(customIconUrl)) {
    return customIconUrl.trim();
  }
  return null;
}
