import type { RpgClassId, RpgHeroGender } from './idleRpg';

export type DenFrameStyle = 'gold' | 'wood' | 'none';

export const DEN_FRAME_STYLES: readonly DenFrameStyle[] = ['gold', 'wood', 'none'] as const;

export const DEN_FRAME_STYLE_LABELS: Record<DenFrameStyle, string> = {
  gold: 'Золотая рама',
  wood: 'Деревянная рама',
  none: 'Без рамы',
};

export interface DenRpgHeroDTO {
  character_name: string;
  gender: RpgHeroGender;
  class_id: RpgClassId;
  class_name: string;
  class_accent_hex: string;
  level: number;
}

export interface DenWallPlacementDTO {
  id: number;
  item_id: string;
  item_name: string;
  item_description: string;
  icon_key: string;
  icon_url: string | null;
  custom_image_url: string | null;
  supports_custom_image: boolean;
  x_percent: number;
  y_percent: number;
  width_percent: number;
  frame_style: DenFrameStyle;
  z_index: number;
  created_at: string;
  updated_at: string;
}

export interface DenWallAvailableItemDTO {
  item_id: string;
  name: string;
  description: string;
  icon_key: string;
  icon_url: string | null;
  supports_custom_image: boolean;
  owned_quantity: number;
  placed_count: number;
}

export interface DenCustomImageUploadResponseDTO {
  id: string;
  url: string;
  content_type: string;
  size_bytes: number;
}

export interface DenSettingsDTO {
  max_wall_segments: number;
  updated_by_username?: string | null;
  updated_at?: string | null;
}

export interface DenStateDTO {
  placements: DenWallPlacementDTO[];
  available_items: DenWallAvailableItemDTO[];
  rpg_hero: DenRpgHeroDTO | null;
  wall_segments: number;
  max_wall_segments: number;
}

export interface DenPlayerSummaryDTO {
  id: number;
  username: string;
  placed_count: number;
  is_current_user: boolean;
}

export interface DenRoomViewDTO extends DenStateDTO {
  owner: {
    id: number;
    username: string;
  };
  is_owner: boolean;
}
