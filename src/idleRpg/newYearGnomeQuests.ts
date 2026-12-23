import type { QuestDefinition } from '../types/idleRpg.ts';
import { CHAPTER_01_SILK_CASE } from './newYearQuests/chapter01SilkCase.ts';
import { CHAPTER_02_ZARK_AMBUSH } from './newYearQuests/chapter02ZarkAmbush.ts';
import { CHAPTER_03_STAGE_TWO_SECRET } from './newYearQuests/chapter03StageTwoSecret.ts';
import { CHAPTER_04_GROVE_BURROW } from './newYearQuests/chapter04GroveBurrow.ts';
import { CHAPTER_05_SEWER_VALMONT } from './newYearQuests/chapter05SewerValmont.ts';
import { CHAPTER_06_SPOOKY_CASTLE } from './newYearQuests/chapter06SpookyCastle.ts';
import { CHAPTER_07_OBSERVATORY_FINALE } from './newYearQuests/chapter07ObservatoryFinale.ts';

/**
 * Новогодняя сюжетная ветка «Дело гномиков-трусокрадов» (главы 1–7).
 * Открывается сразу после обучающей стычки у Aman (`aman_skirmish_tutorial`).
 *
 * Каждая глава вынесена в отдельный модуль в `./newYearQuests/` для удобной поддержки.
 */
export const NEW_YEAR_GNOME_QUESTS: readonly QuestDefinition[] = [
  CHAPTER_01_SILK_CASE,
  CHAPTER_02_ZARK_AMBUSH,
  CHAPTER_03_STAGE_TWO_SECRET,
  CHAPTER_04_GROVE_BURROW,
  CHAPTER_05_SEWER_VALMONT,
  CHAPTER_06_SPOOKY_CASTLE,
  CHAPTER_07_OBSERVATORY_FINALE,
];
