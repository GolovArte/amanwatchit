import type { MascotSpritePose } from '../mascot/mascotTypes';
import type { SnezhokFullFrameId } from '../idleRpg/SnezhokFullBodyPortrait';
import type { SnezhokDealerFrameId } from '../idleRpg/SnezhokDealerPortrait';
import type { SnezhokDiceFrameId } from '../idleRpg/SnezhokDicePortrait';

export type UgolyokVersion = 'v1' | 'v2';

const V1 = '?v=2';
const V2 = '?v=6';

// ---------------------------------------------------------------------------
// Уголёк v1 (сохранённая базовая версия)
// ---------------------------------------------------------------------------

export const UGOLYOK_MASCOT_SPRITE_URLS: Record<MascotSpritePose, string> = {
  sit_a: `/assets/mascot/ugolyok_sit_a.webp${V1}`,
  sit_b: `/assets/mascot/ugolyok_sit_b.webp${V1}`,
  lean_a: `/assets/mascot/ugolyok_lean_a.webp${V1}`,
  lean_b: `/assets/mascot/ugolyok_lean_b.webp${V1}`,
  stand: `/assets/mascot/ugolyok_stand.webp${V1}`,
  crouch: `/assets/mascot/ugolyok_crouch.webp${V1}`,
  jump_air: `/assets/mascot/ugolyok_jump_air.webp${V1}`,
  press_double_hand: `/assets/mascot/ugolyok_press_double_hand.webp${V1}`,
  press_one_hand: `/assets/mascot/ugolyok_press_one_hand.webp${V1}`,
  press_fist_bonk: `/assets/mascot/ugolyok_press_fist_bonk.webp${V1}`,
  run_1: `/assets/mascot/ugolyok_run_1.webp${V1}`,
  run_2: `/assets/mascot/ugolyok_run_2.webp${V1}`,
  run_3: `/assets/mascot/ugolyok_run_3.webp${V1}`,
  run_4: `/assets/mascot/ugolyok_run_4.webp${V1}`,
  stumble: `/assets/mascot/ugolyok_stumble.webp${V1}`,
  fall_panic: `/assets/mascot/ugolyok_fall_panic.webp${V1}`,
  sign_a: `/assets/mascot/ugolyok_sign_a.webp${V1}`,
  sign_b: `/assets/mascot/ugolyok_sign_b.webp${V1}`,
  broom_walk_1: `/assets/mascot/ugolyok_broom_walk_1.webp${V1}`,
  broom_walk_2: `/assets/mascot/ugolyok_broom_walk_2.webp${V1}`,
  broom_walk_3: `/assets/mascot/ugolyok_broom_walk_3.webp${V1}`,
  sweep_1: `/assets/mascot/ugolyok_sweep_1.webp${V1}`,
  sweep_2: `/assets/mascot/ugolyok_sweep_2.webp${V1}`,
  gaze_normal: `/assets/mascot/ugolyok_gaze_normal.webp${V1}`,
  gaze_shock: `/assets/mascot/ugolyok_gaze_shock.webp${V1}`,
  pull_1: `/assets/mascot/ugolyok_pull_1.webp${V1}`,
  pull_2: `/assets/mascot/ugolyok_pull_2.webp${V1}`,
  pant_lying: `/assets/mascot/ugolyok_pant_lying.webp${V1}`,
};

export const UGOLYOK_FULL_FRAME_URLS: Record<SnezhokFullFrameId, string> = {
  idle: `/assets/npcs/ugolyok_full_idle.webp${V1}`,
  talk: `/assets/npcs/ugolyok_full_talk.webp${V1}`,
  smug: `/assets/npcs/ugolyok_full_smug.webp${V1}`,
  shock: `/assets/npcs/ugolyok_full_shock.webp${V1}`,
  beckon: `/assets/npcs/ugolyok_full_beckon.webp${V1}`,
  curtsy: `/assets/npcs/ugolyok_full_curtsy.webp${V1}`,
  cheer: `/assets/npcs/ugolyok_full_cheer.webp${V1}`,
  dance_left: `/assets/npcs/ugolyok_full_dance_left.webp${V1}`,
  dance_right: `/assets/npcs/ugolyok_full_dance_right.webp${V1}`,
};

export const UGOLYOK_DEALER_FRAME_URLS: Record<SnezhokDealerFrameId, string> = {
  neutral: `/assets/npcs/ugolyok_dealer_neutral.webp${V1}`,
  blink: `/assets/npcs/ugolyok_dealer_blink.webp${V1}`,
  wink_right: `/assets/npcs/ugolyok_dealer_idle.webp${V1}`,
  wink_left: `/assets/npcs/ugolyok_dealer_wink_left.webp${V1}`,
  talk: `/assets/npcs/ugolyok_dealer_talk.webp${V1}`,
  deal: `/assets/npcs/ugolyok_dealer_deal.webp${V1}`,
  peek: `/assets/npcs/ugolyok_dealer_peek.webp${V1}`,
  smug: `/assets/npcs/ugolyok_dealer_smug.webp${V1}`,
  shock: `/assets/npcs/ugolyok_dealer_shock.webp${V1}`,
};

export const UGOLYOK_DICE_FRAME_URLS: Record<SnezhokDiceFrameId, string> = {
  idle: `/assets/npcs/ugolyok_dice_idle.webp${V1}`,
  blink: `/assets/npcs/ugolyok_dice_blink.webp${V1}`,
  talk: `/assets/npcs/ugolyok_dice_talk.webp${V1}`,
  shake: `/assets/npcs/ugolyok_dice_shake.webp${V1}`,
  throw: `/assets/npcs/ugolyok_dice_throw.webp${V1}`,
  peek: `/assets/npcs/ugolyok_dice_peek.webp${V1}`,
  smug: `/assets/npcs/ugolyok_dice_smug.webp${V1}`,
  shock: `/assets/npcs/ugolyok_dice_shock.webp${V1}`,
};

export const UGOLYOK_MAID_IDLE_URL = `/assets/npcs/maid_ugolyok.webp${V1}`;
export const UGOLYOK_MAID_SIT_URL = `/assets/npcs/maid_ugolyok_sit.webp${V1}`;
export const UGOLYOK_MAID_WALK_URLS = [
  `/assets/npcs/maid_ugolyok_walk_1.webp${V1}`,
  `/assets/npcs/maid_ugolyok_walk_2.webp${V1}`,
  `/assets/npcs/maid_ugolyok_walk_3.webp${V1}`,
  `/assets/npcs/maid_ugolyok_walk_4.webp${V1}`,
] as const;

// ---------------------------------------------------------------------------
// Уголёк v2 (HD перегенерация + чёткие чёрные контуры и палитра)
// ---------------------------------------------------------------------------

export const UGOLYOK_V2_MASCOT_SPRITE_URLS: Record<MascotSpritePose, string> = {
  sit_a: `/assets/mascot/ugolyok_v2_sit_a.webp${V2}`,
  sit_b: `/assets/mascot/ugolyok_v2_sit_b.webp${V2}`,
  lean_a: `/assets/mascot/ugolyok_v2_lean_a.webp${V2}`,
  lean_b: `/assets/mascot/ugolyok_v2_lean_b.webp${V2}`,
  stand: `/assets/mascot/ugolyok_v2_stand.webp${V2}`,
  crouch: `/assets/mascot/ugolyok_v2_crouch.webp${V2}`,
  jump_air: `/assets/mascot/ugolyok_v2_jump_air.webp${V2}`,
  press_double_hand: `/assets/mascot/ugolyok_v2_press_double_hand.webp${V2}`,
  press_one_hand: `/assets/mascot/ugolyok_v2_press_one_hand.webp${V2}`,
  press_fist_bonk: `/assets/mascot/ugolyok_v2_press_fist_bonk.webp${V2}`,
  run_1: `/assets/mascot/ugolyok_v2_run_1.webp${V2}`,
  run_2: `/assets/mascot/ugolyok_v2_run_2.webp${V2}`,
  run_3: `/assets/mascot/ugolyok_v2_run_3.webp${V2}`,
  run_4: `/assets/mascot/ugolyok_v2_run_4.webp${V2}`,
  stumble: `/assets/mascot/ugolyok_v2_stumble.webp${V2}`,
  fall_panic: `/assets/mascot/ugolyok_v2_fall_panic.webp${V2}`,
  sign_a: `/assets/mascot/ugolyok_v2_sign_a.webp${V2}`,
  sign_b: `/assets/mascot/ugolyok_v2_sign_b.webp${V2}`,
  broom_walk_1: `/assets/mascot/ugolyok_v2_broom_walk_1.webp${V2}`,
  broom_walk_2: `/assets/mascot/ugolyok_v2_broom_walk_2.webp${V2}`,
  broom_walk_3: `/assets/mascot/ugolyok_v2_broom_walk_3.webp${V2}`,
  sweep_1: `/assets/mascot/ugolyok_v2_sweep_1.webp${V2}`,
  sweep_2: `/assets/mascot/ugolyok_v2_sweep_2.webp${V2}`,
  gaze_normal: `/assets/mascot/ugolyok_v2_gaze_normal.webp${V2}`,
  gaze_shock: `/assets/mascot/ugolyok_v2_gaze_shock.webp${V2}`,
  pull_1: `/assets/mascot/ugolyok_v2_pull_1.webp${V2}`,
  pull_2: `/assets/mascot/ugolyok_v2_pull_2.webp${V2}`,
  pant_lying: `/assets/mascot/ugolyok_v2_pant_lying.webp${V2}`,
};

export const UGOLYOK_V2_FINISH_SPRITE_URLS = {
  wait: `/assets/mascot/ugolyok_v2_finish_wait.webp${V2}`,
  zero: `/assets/mascot/ugolyok_v2_finish_zero.webp${V2}`,
  half: `/assets/mascot/ugolyok_v2_finish_half.webp${V2}`,
  stumble: `/assets/mascot/ugolyok_v2_stumble.webp${V2}`,
  shrug: `/assets/mascot/ugolyok_v2_finish_shrug.webp${V2}`,
  cheer: `/assets/mascot/ugolyok_v2_finish_cheer.webp${V2}`,
  sign_a: `/assets/mascot/ugolyok_v2_sign_a.webp${V2}`,
  sign_b: `/assets/mascot/ugolyok_v2_sign_b.webp${V2}`,
  jackpot: `/assets/mascot/ugolyok_v2_finish_jackpot.webp${V2}`,
} as const;

export const UGOLYOK_V2_FULL_FRAME_URLS: Record<SnezhokFullFrameId, string> = {
  idle: `/assets/npcs/ugolyok_v2_full_idle.webp${V2}`,
  talk: `/assets/npcs/ugolyok_v2_full_talk.webp${V2}`,
  smug: `/assets/npcs/ugolyok_v2_full_smug.webp${V2}`,
  shock: `/assets/npcs/ugolyok_v2_full_shock.webp${V2}`,
  beckon: `/assets/npcs/ugolyok_v2_full_beckon.webp${V2}`,
  curtsy: `/assets/npcs/ugolyok_v2_full_curtsy.webp${V2}`,
  cheer: `/assets/npcs/ugolyok_v2_full_cheer.webp${V2}`,
  dance_left: `/assets/npcs/ugolyok_v2_full_dance_left.webp${V2}`,
  dance_right: `/assets/npcs/ugolyok_v2_full_dance_right.webp${V2}`,
};

export const UGOLYOK_V2_DEALER_FRAME_URLS: Record<SnezhokDealerFrameId, string> = {
  neutral: `/assets/npcs/ugolyok_v2_dealer_neutral.webp${V2}`,
  blink: `/assets/npcs/ugolyok_v2_dealer_blink.webp${V2}`,
  wink_right: `/assets/npcs/ugolyok_v2_dealer_idle.webp${V2}`,
  wink_left: `/assets/npcs/ugolyok_v2_dealer_wink_left.webp${V2}`,
  talk: `/assets/npcs/ugolyok_v2_dealer_talk.webp${V2}`,
  deal: `/assets/npcs/ugolyok_v2_dealer_deal.webp${V2}`,
  peek: `/assets/npcs/ugolyok_v2_dealer_peek.webp${V2}`,
  smug: `/assets/npcs/ugolyok_v2_dealer_smug.webp${V2}`,
  shock: `/assets/npcs/ugolyok_v2_dealer_shock.webp${V2}`,
};

export const UGOLYOK_V2_DICE_FRAME_URLS: Record<SnezhokDiceFrameId, string> = {
  idle: `/assets/npcs/ugolyok_v2_dice_idle.webp${V2}`,
  blink: `/assets/npcs/ugolyok_v2_dice_blink.webp${V2}`,
  talk: `/assets/npcs/ugolyok_v2_dice_talk.webp${V2}`,
  shake: `/assets/npcs/ugolyok_v2_dice_shake.webp${V2}`,
  throw: `/assets/npcs/ugolyok_v2_dice_throw.webp${V2}`,
  peek: `/assets/npcs/ugolyok_v2_dice_peek.webp${V2}`,
  smug: `/assets/npcs/ugolyok_v2_dice_smug.webp${V2}`,
  shock: `/assets/npcs/ugolyok_v2_dice_shock.webp${V2}`,
};

export const UGOLYOK_V2_MAID_IDLE_URL = `/assets/npcs/maid_ugolyok_v2.webp${V2}`;
export const UGOLYOK_V2_MAID_SIT_URL = `/assets/npcs/maid_ugolyok_v2_sit.webp${V2}`;
export const UGOLYOK_V2_MAID_WALK_URLS = [
  `/assets/npcs/maid_ugolyok_v2_walk_1.webp${V2}`,
  `/assets/npcs/maid_ugolyok_v2_walk_2.webp${V2}`,
  `/assets/npcs/maid_ugolyok_v2_walk_3.webp${V2}`,
  `/assets/npcs/maid_ugolyok_v2_walk_4.webp${V2}`,
] as const;

export function getUgolyokAssets(version: UgolyokVersion) {
  if (version === 'v1') {
    return {
      mascot: UGOLYOK_MASCOT_SPRITE_URLS,
      full: UGOLYOK_FULL_FRAME_URLS,
      dealer: UGOLYOK_DEALER_FRAME_URLS,
      dice: UGOLYOK_DICE_FRAME_URLS,
      maidIdle: UGOLYOK_MAID_IDLE_URL,
      maidSit: UGOLYOK_MAID_SIT_URL,
      maidWalk: UGOLYOK_MAID_WALK_URLS,
    };
  }
  return {
    mascot: UGOLYOK_V2_MASCOT_SPRITE_URLS,
    full: UGOLYOK_V2_FULL_FRAME_URLS,
    dealer: UGOLYOK_V2_DEALER_FRAME_URLS,
    dice: UGOLYOK_V2_DICE_FRAME_URLS,
    maidIdle: UGOLYOK_V2_MAID_IDLE_URL,
    maidSit: UGOLYOK_V2_MAID_SIT_URL,
    maidWalk: UGOLYOK_V2_MAID_WALK_URLS,
  };
}
