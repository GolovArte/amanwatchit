import type { MascotSpritePose } from '../mascot/mascotTypes';
import type { SnezhokFullFrameId } from '../idleRpg/SnezhokFullBodyPortrait';
import type { SnezhokDealerFrameId } from '../idleRpg/SnezhokDealerPortrait';
import type { SnezhokDiceFrameId } from '../idleRpg/SnezhokDicePortrait';

const V = '?v=2';

export const UGOLYOK_MASCOT_SPRITE_URLS: Record<MascotSpritePose, string> = {
  sit_a: `/assets/mascot/ugolyok_sit_a.png${V}`,
  sit_b: `/assets/mascot/ugolyok_sit_b.png${V}`,
  lean_a: `/assets/mascot/ugolyok_lean_a.png${V}`,
  lean_b: `/assets/mascot/ugolyok_lean_b.png${V}`,
  stand: `/assets/mascot/ugolyok_stand.png${V}`,
  crouch: `/assets/mascot/ugolyok_crouch.png${V}`,
  jump_air: `/assets/mascot/ugolyok_jump_air.png${V}`,
  press_double_hand: `/assets/mascot/ugolyok_press_double_hand.png${V}`,
  press_one_hand: `/assets/mascot/ugolyok_press_one_hand.png${V}`,
  press_fist_bonk: `/assets/mascot/ugolyok_press_fist_bonk.png${V}`,
  run_1: `/assets/mascot/ugolyok_run_1.png${V}`,
  run_2: `/assets/mascot/ugolyok_run_2.png${V}`,
  run_3: `/assets/mascot/ugolyok_run_3.png${V}`,
  run_4: `/assets/mascot/ugolyok_run_4.png${V}`,
  stumble: `/assets/mascot/ugolyok_stumble.png${V}`,
  fall_panic: `/assets/mascot/ugolyok_fall_panic.png${V}`,
  sign_a: `/assets/mascot/ugolyok_sign_a.png${V}`,
  sign_b: `/assets/mascot/ugolyok_sign_b.png${V}`,
  broom_walk_1: `/assets/mascot/ugolyok_broom_walk_1.png${V}`,
  broom_walk_2: `/assets/mascot/ugolyok_broom_walk_2.png${V}`,
  broom_walk_3: `/assets/mascot/ugolyok_broom_walk_3.png${V}`,
  sweep_1: `/assets/mascot/ugolyok_sweep_1.png${V}`,
  sweep_2: `/assets/mascot/ugolyok_sweep_2.png${V}`,
  gaze_normal: `/assets/mascot/ugolyok_gaze_normal.png${V}`,
  gaze_shock: `/assets/mascot/ugolyok_gaze_shock.png${V}`,
  pull_1: `/assets/mascot/ugolyok_pull_1.png${V}`,
  pull_2: `/assets/mascot/ugolyok_pull_2.png${V}`,
  pant_lying: `/assets/mascot/ugolyok_pant_lying.png${V}`,
};

export const UGOLYOK_FULL_FRAME_URLS: Record<SnezhokFullFrameId, string> = {
  idle: `/assets/npcs/ugolyok_full_idle.png${V}`,
  talk: `/assets/npcs/ugolyok_full_talk.png${V}`,
  smug: `/assets/npcs/ugolyok_full_smug.png${V}`,
  shock: `/assets/npcs/ugolyok_full_shock.png${V}`,
  beckon: `/assets/npcs/ugolyok_full_beckon.png${V}`,
  curtsy: `/assets/npcs/ugolyok_full_curtsy.png${V}`,
  cheer: `/assets/npcs/ugolyok_full_cheer.png${V}`,
  dance_left: `/assets/npcs/ugolyok_full_dance_left.png${V}`,
  dance_right: `/assets/npcs/ugolyok_full_dance_right.png${V}`,
};

export const UGOLYOK_DEALER_FRAME_URLS: Record<SnezhokDealerFrameId, string> = {
  neutral: `/assets/npcs/ugolyok_dealer_neutral.png${V}`,
  blink: `/assets/npcs/ugolyok_dealer_blink.png${V}`,
  wink_right: `/assets/npcs/ugolyok_dealer_idle.png${V}`,
  wink_left: `/assets/npcs/ugolyok_dealer_wink_left.png${V}`,
  talk: `/assets/npcs/ugolyok_dealer_talk.png${V}`,
  deal: `/assets/npcs/ugolyok_dealer_deal.png${V}`,
  peek: `/assets/npcs/ugolyok_dealer_peek.png${V}`,
  smug: `/assets/npcs/ugolyok_dealer_smug.png${V}`,
  shock: `/assets/npcs/ugolyok_dealer_shock.png${V}`,
};

export const UGOLYOK_DICE_FRAME_URLS: Record<SnezhokDiceFrameId, string> = {
  idle: `/assets/npcs/ugolyok_dice_idle.png${V}`,
  blink: `/assets/npcs/ugolyok_dice_blink.png${V}`,
  talk: `/assets/npcs/ugolyok_dice_talk.png${V}`,
  shake: `/assets/npcs/ugolyok_dice_shake.png${V}`,
  throw: `/assets/npcs/ugolyok_dice_throw.png${V}`,
  peek: `/assets/npcs/ugolyok_dice_peek.png${V}`,
  smug: `/assets/npcs/ugolyok_dice_smug.png${V}`,
  shock: `/assets/npcs/ugolyok_dice_shock.png${V}`,
};

export const UGOLYOK_MAID_IDLE_URL = `/assets/npcs/maid_ugolyok.png${V}`;
export const UGOLYOK_MAID_SIT_URL = `/assets/npcs/maid_ugolyok_sit.png${V}`;
export const UGOLYOK_MAID_WALK_URLS = [
  `/assets/npcs/maid_ugolyok_walk_1.png${V}`,
  `/assets/npcs/maid_ugolyok_walk_2.png${V}`,
  `/assets/npcs/maid_ugolyok_walk_3.png${V}`,
  `/assets/npcs/maid_ugolyok_walk_4.png${V}`,
] as const;
