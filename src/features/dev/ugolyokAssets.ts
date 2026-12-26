import type { MascotSpritePose } from '../mascot/mascotTypes';
import type { SnezhokFullFrameId } from '../idleRpg/SnezhokFullBodyPortrait';
import type { SnezhokDealerFrameId } from '../idleRpg/SnezhokDealerPortrait';
import type { SnezhokDiceFrameId } from '../idleRpg/SnezhokDicePortrait';

export const UGOLYOK_MASCOT_SPRITE_URLS: Record<MascotSpritePose, string> = {
  sit_a: '/assets/mascot/ugolyok_sit_a.png',
  sit_b: '/assets/mascot/ugolyok_sit_b.png',
  lean_a: '/assets/mascot/ugolyok_lean_a.png',
  lean_b: '/assets/mascot/ugolyok_lean_b.png',
  stand: '/assets/mascot/ugolyok_stand.png',
  crouch: '/assets/mascot/ugolyok_crouch.png',
  jump_air: '/assets/mascot/ugolyok_jump_air.png',
  press_double_hand: '/assets/mascot/ugolyok_press_double_hand.png',
  press_one_hand: '/assets/mascot/ugolyok_press_one_hand.png',
  press_fist_bonk: '/assets/mascot/ugolyok_press_fist_bonk.png',
  run_1: '/assets/mascot/ugolyok_run_1.png',
  run_2: '/assets/mascot/ugolyok_run_2.png',
  run_3: '/assets/mascot/ugolyok_run_3.png',
  run_4: '/assets/mascot/ugolyok_run_4.png',
  stumble: '/assets/mascot/ugolyok_stumble.png',
  fall_panic: '/assets/mascot/ugolyok_fall_panic.png',
  sign_a: '/assets/mascot/ugolyok_sign_a.png',
  sign_b: '/assets/mascot/ugolyok_sign_b.png',
  broom_walk_1: '/assets/mascot/ugolyok_broom_walk_1.png',
  broom_walk_2: '/assets/mascot/ugolyok_broom_walk_2.png',
  broom_walk_3: '/assets/mascot/ugolyok_broom_walk_3.png',
  sweep_1: '/assets/mascot/ugolyok_sweep_1.png',
  sweep_2: '/assets/mascot/ugolyok_sweep_2.png',
  gaze_normal: '/assets/mascot/ugolyok_gaze_normal.png',
  gaze_shock: '/assets/mascot/ugolyok_gaze_shock.png',
  pull_1: '/assets/mascot/ugolyok_pull_1.png',
  pull_2: '/assets/mascot/ugolyok_pull_2.png',
  pant_lying: '/assets/mascot/ugolyok_pant_lying.png',
};

export const UGOLYOK_FULL_FRAME_URLS: Record<SnezhokFullFrameId, string> = {
  idle: '/assets/npcs/ugolyok_full_idle.png',
  talk: '/assets/npcs/ugolyok_full_talk.png',
  smug: '/assets/npcs/ugolyok_full_smug.png',
  shock: '/assets/npcs/ugolyok_full_shock.png',
  beckon: '/assets/npcs/ugolyok_full_beckon.png',
  curtsy: '/assets/npcs/ugolyok_full_curtsy.png',
  cheer: '/assets/npcs/ugolyok_full_cheer.png',
  dance_left: '/assets/npcs/ugolyok_full_dance_left.png',
  dance_right: '/assets/npcs/ugolyok_full_dance_right.png',
};

export const UGOLYOK_DEALER_FRAME_URLS: Record<SnezhokDealerFrameId, string> = {
  neutral: '/assets/npcs/ugolyok_dealer_neutral.png',
  blink: '/assets/npcs/ugolyok_dealer_blink.png',
  wink_right: '/assets/npcs/ugolyok_dealer_idle.png',
  wink_left: '/assets/npcs/ugolyok_dealer_wink_left.png',
  talk: '/assets/npcs/ugolyok_dealer_talk.png',
  deal: '/assets/npcs/ugolyok_dealer_deal.png',
  peek: '/assets/npcs/ugolyok_dealer_peek.png',
  smug: '/assets/npcs/ugolyok_dealer_smug.png',
  shock: '/assets/npcs/ugolyok_dealer_shock.png',
};

export const UGOLYOK_DICE_FRAME_URLS: Record<SnezhokDiceFrameId, string> = {
  idle: '/assets/npcs/ugolyok_dice_idle.png',
  blink: '/assets/npcs/ugolyok_dice_blink.png',
  talk: '/assets/npcs/ugolyok_dice_talk.png',
  shake: '/assets/npcs/ugolyok_dice_shake.png',
  throw: '/assets/npcs/ugolyok_dice_throw.png',
  peek: '/assets/npcs/ugolyok_dice_peek.png',
  smug: '/assets/npcs/ugolyok_dice_smug.png',
  shock: '/assets/npcs/ugolyok_dice_shock.png',
};

export const UGOLYOK_MAID_IDLE_URL = '/assets/npcs/maid_ugolyok.png';
export const UGOLYOK_MAID_SIT_URL = '/assets/npcs/maid_ugolyok_sit.png';
export const UGOLYOK_MAID_WALK_URLS = [
  '/assets/npcs/maid_ugolyok_walk_1.png',
  '/assets/npcs/maid_ugolyok_walk_2.png',
  '/assets/npcs/maid_ugolyok_walk_3.png',
  '/assets/npcs/maid_ugolyok_walk_4.png',
] as const;
