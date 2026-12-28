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
  sit_a: `/assets/mascot/ugolyok_sit_a.png${V1}`,
  sit_b: `/assets/mascot/ugolyok_sit_b.png${V1}`,
  lean_a: `/assets/mascot/ugolyok_lean_a.png${V1}`,
  lean_b: `/assets/mascot/ugolyok_lean_b.png${V1}`,
  stand: `/assets/mascot/ugolyok_stand.png${V1}`,
  crouch: `/assets/mascot/ugolyok_crouch.png${V1}`,
  jump_air: `/assets/mascot/ugolyok_jump_air.png${V1}`,
  press_double_hand: `/assets/mascot/ugolyok_press_double_hand.png${V1}`,
  press_one_hand: `/assets/mascot/ugolyok_press_one_hand.png${V1}`,
  press_fist_bonk: `/assets/mascot/ugolyok_press_fist_bonk.png${V1}`,
  run_1: `/assets/mascot/ugolyok_run_1.png${V1}`,
  run_2: `/assets/mascot/ugolyok_run_2.png${V1}`,
  run_3: `/assets/mascot/ugolyok_run_3.png${V1}`,
  run_4: `/assets/mascot/ugolyok_run_4.png${V1}`,
  stumble: `/assets/mascot/ugolyok_stumble.png${V1}`,
  fall_panic: `/assets/mascot/ugolyok_fall_panic.png${V1}`,
  sign_a: `/assets/mascot/ugolyok_sign_a.png${V1}`,
  sign_b: `/assets/mascot/ugolyok_sign_b.png${V1}`,
  broom_walk_1: `/assets/mascot/ugolyok_broom_walk_1.png${V1}`,
  broom_walk_2: `/assets/mascot/ugolyok_broom_walk_2.png${V1}`,
  broom_walk_3: `/assets/mascot/ugolyok_broom_walk_3.png${V1}`,
  sweep_1: `/assets/mascot/ugolyok_sweep_1.png${V1}`,
  sweep_2: `/assets/mascot/ugolyok_sweep_2.png${V1}`,
  gaze_normal: `/assets/mascot/ugolyok_gaze_normal.png${V1}`,
  gaze_shock: `/assets/mascot/ugolyok_gaze_shock.png${V1}`,
  pull_1: `/assets/mascot/ugolyok_pull_1.png${V1}`,
  pull_2: `/assets/mascot/ugolyok_pull_2.png${V1}`,
  pant_lying: `/assets/mascot/ugolyok_pant_lying.png${V1}`,
};

export const UGOLYOK_FULL_FRAME_URLS: Record<SnezhokFullFrameId, string> = {
  idle: `/assets/npcs/ugolyok_full_idle.png${V1}`,
  talk: `/assets/npcs/ugolyok_full_talk.png${V1}`,
  smug: `/assets/npcs/ugolyok_full_smug.png${V1}`,
  shock: `/assets/npcs/ugolyok_full_shock.png${V1}`,
  beckon: `/assets/npcs/ugolyok_full_beckon.png${V1}`,
  curtsy: `/assets/npcs/ugolyok_full_curtsy.png${V1}`,
  cheer: `/assets/npcs/ugolyok_full_cheer.png${V1}`,
  dance_left: `/assets/npcs/ugolyok_full_dance_left.png${V1}`,
  dance_right: `/assets/npcs/ugolyok_full_dance_right.png${V1}`,
};

export const UGOLYOK_DEALER_FRAME_URLS: Record<SnezhokDealerFrameId, string> = {
  neutral: `/assets/npcs/ugolyok_dealer_neutral.png${V1}`,
  blink: `/assets/npcs/ugolyok_dealer_blink.png${V1}`,
  wink_right: `/assets/npcs/ugolyok_dealer_idle.png${V1}`,
  wink_left: `/assets/npcs/ugolyok_dealer_wink_left.png${V1}`,
  talk: `/assets/npcs/ugolyok_dealer_talk.png${V1}`,
  deal: `/assets/npcs/ugolyok_dealer_deal.png${V1}`,
  peek: `/assets/npcs/ugolyok_dealer_peek.png${V1}`,
  smug: `/assets/npcs/ugolyok_dealer_smug.png${V1}`,
  shock: `/assets/npcs/ugolyok_dealer_shock.png${V1}`,
};

export const UGOLYOK_DICE_FRAME_URLS: Record<SnezhokDiceFrameId, string> = {
  idle: `/assets/npcs/ugolyok_dice_idle.png${V1}`,
  blink: `/assets/npcs/ugolyok_dice_blink.png${V1}`,
  talk: `/assets/npcs/ugolyok_dice_talk.png${V1}`,
  shake: `/assets/npcs/ugolyok_dice_shake.png${V1}`,
  throw: `/assets/npcs/ugolyok_dice_throw.png${V1}`,
  peek: `/assets/npcs/ugolyok_dice_peek.png${V1}`,
  smug: `/assets/npcs/ugolyok_dice_smug.png${V1}`,
  shock: `/assets/npcs/ugolyok_dice_shock.png${V1}`,
};

export const UGOLYOK_MAID_IDLE_URL = `/assets/npcs/maid_ugolyok.png${V1}`;
export const UGOLYOK_MAID_SIT_URL = `/assets/npcs/maid_ugolyok_sit.png${V1}`;
export const UGOLYOK_MAID_WALK_URLS = [
  `/assets/npcs/maid_ugolyok_walk_1.png${V1}`,
  `/assets/npcs/maid_ugolyok_walk_2.png${V1}`,
  `/assets/npcs/maid_ugolyok_walk_3.png${V1}`,
  `/assets/npcs/maid_ugolyok_walk_4.png${V1}`,
] as const;

// ---------------------------------------------------------------------------
// Уголёк v2 (HD перегенерация + чёткие чёрные контуры и палитра)
// ---------------------------------------------------------------------------

export const UGOLYOK_V2_MASCOT_SPRITE_URLS: Record<MascotSpritePose, string> = {
  sit_a: `/assets/mascot/ugolyok_v2_sit_a.png${V2}`,
  sit_b: `/assets/mascot/ugolyok_v2_sit_b.png${V2}`,
  lean_a: `/assets/mascot/ugolyok_v2_lean_a.png${V2}`,
  lean_b: `/assets/mascot/ugolyok_v2_lean_b.png${V2}`,
  stand: `/assets/mascot/ugolyok_v2_stand.png${V2}`,
  crouch: `/assets/mascot/ugolyok_v2_crouch.png${V2}`,
  jump_air: `/assets/mascot/ugolyok_v2_jump_air.png${V2}`,
  press_double_hand: `/assets/mascot/ugolyok_v2_press_double_hand.png${V2}`,
  press_one_hand: `/assets/mascot/ugolyok_v2_press_one_hand.png${V2}`,
  press_fist_bonk: `/assets/mascot/ugolyok_v2_press_fist_bonk.png${V2}`,
  run_1: `/assets/mascot/ugolyok_v2_run_1.png${V2}`,
  run_2: `/assets/mascot/ugolyok_v2_run_2.png${V2}`,
  run_3: `/assets/mascot/ugolyok_v2_run_3.png${V2}`,
  run_4: `/assets/mascot/ugolyok_v2_run_4.png${V2}`,
  stumble: `/assets/mascot/ugolyok_v2_stumble.png${V2}`,
  fall_panic: `/assets/mascot/ugolyok_v2_fall_panic.png${V2}`,
  sign_a: `/assets/mascot/ugolyok_v2_sign_a.png${V2}`,
  sign_b: `/assets/mascot/ugolyok_v2_sign_b.png${V2}`,
  broom_walk_1: `/assets/mascot/ugolyok_v2_broom_walk_1.png${V2}`,
  broom_walk_2: `/assets/mascot/ugolyok_v2_broom_walk_2.png${V2}`,
  broom_walk_3: `/assets/mascot/ugolyok_v2_broom_walk_3.png${V2}`,
  sweep_1: `/assets/mascot/ugolyok_v2_sweep_1.png${V2}`,
  sweep_2: `/assets/mascot/ugolyok_v2_sweep_2.png${V2}`,
  gaze_normal: `/assets/mascot/ugolyok_v2_gaze_normal.png${V2}`,
  gaze_shock: `/assets/mascot/ugolyok_v2_gaze_shock.png${V2}`,
  pull_1: `/assets/mascot/ugolyok_v2_pull_1.png${V2}`,
  pull_2: `/assets/mascot/ugolyok_v2_pull_2.png${V2}`,
  pant_lying: `/assets/mascot/ugolyok_v2_pant_lying.png${V2}`,
};

export const UGOLYOK_V2_FINISH_SPRITE_URLS = {
  wait: `/assets/mascot/ugolyok_v2_finish_wait.png${V2}`,
  zero: `/assets/mascot/ugolyok_v2_finish_zero.png${V2}`,
  half: `/assets/mascot/ugolyok_v2_finish_half.png${V2}`,
  stumble: `/assets/mascot/ugolyok_v2_stumble.png${V2}`,
  shrug: `/assets/mascot/ugolyok_v2_finish_shrug.png${V2}`,
  cheer: `/assets/mascot/ugolyok_v2_finish_cheer.png${V2}`,
  sign_a: `/assets/mascot/ugolyok_v2_sign_a.png${V2}`,
  sign_b: `/assets/mascot/ugolyok_v2_sign_b.png${V2}`,
  jackpot: `/assets/mascot/ugolyok_v2_finish_jackpot.png${V2}`,
} as const;

export const UGOLYOK_V2_FULL_FRAME_URLS: Record<SnezhokFullFrameId, string> = {
  idle: `/assets/npcs/ugolyok_v2_full_idle.png${V2}`,
  talk: `/assets/npcs/ugolyok_v2_full_talk.png${V2}`,
  smug: `/assets/npcs/ugolyok_v2_full_smug.png${V2}`,
  shock: `/assets/npcs/ugolyok_v2_full_shock.png${V2}`,
  beckon: `/assets/npcs/ugolyok_v2_full_beckon.png${V2}`,
  curtsy: `/assets/npcs/ugolyok_v2_full_curtsy.png${V2}`,
  cheer: `/assets/npcs/ugolyok_v2_full_cheer.png${V2}`,
  dance_left: `/assets/npcs/ugolyok_v2_full_dance_left.png${V2}`,
  dance_right: `/assets/npcs/ugolyok_v2_full_dance_right.png${V2}`,
};

export const UGOLYOK_V2_DEALER_FRAME_URLS: Record<SnezhokDealerFrameId, string> = {
  neutral: `/assets/npcs/ugolyok_v2_dealer_neutral.png${V2}`,
  blink: `/assets/npcs/ugolyok_v2_dealer_blink.png${V2}`,
  wink_right: `/assets/npcs/ugolyok_v2_dealer_idle.png${V2}`,
  wink_left: `/assets/npcs/ugolyok_v2_dealer_wink_left.png${V2}`,
  talk: `/assets/npcs/ugolyok_v2_dealer_talk.png${V2}`,
  deal: `/assets/npcs/ugolyok_v2_dealer_deal.png${V2}`,
  peek: `/assets/npcs/ugolyok_v2_dealer_peek.png${V2}`,
  smug: `/assets/npcs/ugolyok_v2_dealer_smug.png${V2}`,
  shock: `/assets/npcs/ugolyok_v2_dealer_shock.png${V2}`,
};

export const UGOLYOK_V2_DICE_FRAME_URLS: Record<SnezhokDiceFrameId, string> = {
  idle: `/assets/npcs/ugolyok_v2_dice_idle.png${V2}`,
  blink: `/assets/npcs/ugolyok_v2_dice_blink.png${V2}`,
  talk: `/assets/npcs/ugolyok_v2_dice_talk.png${V2}`,
  shake: `/assets/npcs/ugolyok_v2_dice_shake.png${V2}`,
  throw: `/assets/npcs/ugolyok_v2_dice_throw.png${V2}`,
  peek: `/assets/npcs/ugolyok_v2_dice_peek.png${V2}`,
  smug: `/assets/npcs/ugolyok_v2_dice_smug.png${V2}`,
  shock: `/assets/npcs/ugolyok_v2_dice_shock.png${V2}`,
};

export const UGOLYOK_V2_MAID_IDLE_URL = `/assets/npcs/maid_ugolyok_v2.png${V2}`;
export const UGOLYOK_V2_MAID_SIT_URL = `/assets/npcs/maid_ugolyok_v2_sit.png${V2}`;
export const UGOLYOK_V2_MAID_WALK_URLS = [
  `/assets/npcs/maid_ugolyok_v2_walk_1.png${V2}`,
  `/assets/npcs/maid_ugolyok_v2_walk_2.png${V2}`,
  `/assets/npcs/maid_ugolyok_v2_walk_3.png${V2}`,
  `/assets/npcs/maid_ugolyok_v2_walk_4.png${V2}`,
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
