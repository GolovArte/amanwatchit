import type { NyQuestClueDTO } from './nyQuest';

export type RpgRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type EquipmentSlot = 'weapon' | 'offhand' | 'armor' | 'helm' | 'accessory';

export type RpgStatKey =
  | 'damage'
  | 'defense'
  | 'maxHp'
  | 'maxFatigue'
  | 'critChance'
  | 'strength'
  | 'agility'
  | 'intellect'
  | 'charisma';

export type RpgCheckStatKey = 'strength' | 'agility' | 'intellect' | 'charisma' | 'defense';

export type RpgClassId =
  | 'wanderer'
  | 'warrior'
  | 'barbarian'
  | 'mage'
  | 'ranger'
  | 'paladin'
  | 'rogue'
  | 'necromancer';

export type RpgHeroGender = 'male' | 'female';

export type RpgStarterClassId =
  | 'warrior'
  | 'barbarian'
  | 'mage'
  | 'ranger'
  | 'rogue'
  | 'wanderer';

export type RpgBackstoryId =
  | 'warrior_citadel_oath'
  | 'warrior_arena_duelist'
  | 'warrior_fallen_house'
  | 'barbarian_frost_clan'
  | 'barbarian_beast_breaker'
  | 'barbarian_broken_chains'
  | 'mage_rune_tower'
  | 'mage_wild_spark'
  | 'mage_court_astrologer'
  | 'ranger_whispering_grove'
  | 'ranger_border_scout'
  | 'ranger_bounty_tracker'
  | 'rogue_alley_shadow'
  | 'rogue_silver_tongue'
  | 'rogue_guild_defector'
  | 'wanderer_caravan_envoy'
  | 'wanderer_chronicler'
  | 'wanderer_storm_survivor';

export interface RpgBackstoryGenderCopy {
  name: string;
  tagline: string;
  description: string;
}

export interface RpgBackstoryDefinition {
  id: RpgBackstoryId;
  classId: RpgStarterClassId;
  name: string;
  tagline: string;
  description: string;
  byGender?: Record<RpgHeroGender, RpgBackstoryGenderCopy>;
  bonusStats: Partial<RpgStatsBlock>;
  bonusGold: number;
  bonusSummary: string;
}

export interface RpgStarterClassPreset {
  classId: RpgStarterClassId;
  equippedIds: readonly string[];
  bagIds: readonly string[];
  pitch: string;
}

export type EquipmentClassTag =
  | 'sword'
  | 'axe'
  | 'staff'
  | 'bow'
  | 'dagger'
  | 'shield'
  | 'heavy'
  | 'leather'
  | 'robe'
  | 'holy'
  | 'dark'
  | 'furry';

export type RpgLocationType = 'peaceful' | 'hostile';

export type RpgArenaBiome = 'forest' | 'snow' | 'field' | 'lava' | 'dungeon';

export type RpgLocationKind = 'town' | 'wilds' | 'dungeon';

export interface RpgMapPoint {
  /** Horizontal percentage on the 16:9 world map canvas (0..100). */
  x: number;
  /** Vertical percentage on the 16:9 world map canvas (0..100). */
  y: number;
}

export interface RpgStatsBlock {
  damage: number;
  defense: number;
  maxHp: number;
  maxFatigue: number;
  critChance: number;
  strength: number;
  agility: number;
  intellect: number;
  charisma: number;
}

export interface RpgClassDefinition {
  id: RpgClassId;
  name: string;
  title: string;
  description: string;
  accentHex: string;
  /** Tags contributed by equipped gear that activate this class. */
  tagWeights: Partial<Record<EquipmentClassTag, number>>;
  /** Minimum weighted tag score required to unlock this class over Wanderer. */
  minScore: number;
  /** Multiplicative / flat bonuses granted while this class is active. */
  bonuses: {
    damagePct?: number;
    defensePct?: number;
    maxHpPct?: number;
    critChanceFlat?: number;
    strengthPct?: number;
    agilityPct?: number;
    intellectPct?: number;
    charismaPct?: number;
    lifestealPct?: number;
    regenPerTick?: number;
  };
  bonusSummary: string;
  requirementHint: string;
}

export interface EquipmentTemplate {
  id: string;
  name: string;
  slot: EquipmentSlot;
  rarity: RpgRarity;
  levelReq: number;
  iconKey: string;
  description: string;
  stats: Partial<RpgStatsBlock>;
  classTags: readonly EquipmentClassTag[];
  sellGold: number;
  buyGold?: number;
  /** Optional location IDs where this item can drop from hostile enemies. */
  dropLocations?: readonly string[];
}

export interface RpgConsumableTemplate {
  id: string;
  name: string;
  rarity: RpgRarity;
  levelReq: number;
  iconKey: string;
  description: string;
  /** Immediate fatigue points restored upon using this item. */
  restoreFatigue: number;
  /** Optional HP restored upon using this item. */
  restoreHp?: number;
  /** Optional temporary buff granting extra max fatigue for a duration. */
  buffName?: string;
  buffMaxFatigue?: number;
  buffDurationMinutes?: number;
  /** Optional skirmish combat effect: removes all negative status effects on target. */
  cleansesDebuffs?: boolean;
  /** Optional skirmish combat buff applied on target during tactical skirmishes. */
  skirmishBuffId?: 'empowered' | 'focused' | 'enduring';
  /** Duration in turns for the skirmish combat buff (defaults to 3). */
  skirmishBuffTurns?: number;
  sellGold: number;
  buyGold: number;
}

export interface EnemyDefinition {
  id: string;
  name: string;
  level: number;
  spriteKey: string;
  isBoss?: boolean;
  /** Optional explicit override for how many attack/defense skills this enemy uses in skirmishes (2–4). */
  skirmishSkillCount?: 2 | 3 | 4;
  maxHp: number;
  damage: number;
  defense: number;
  xpReward: number;
  goldMin: number;
  goldMax: number;
  dropChance: number;
  lootPoolIds: readonly string[];
}

export interface LocationAmbientNpc {
  id: string;
  spriteKey: string;
  name: string;
  roleTitle: string;
  line: string;
  /** Optional quick action available from this townsfolk's dialogue bubble. */
  quickAction?: 'rest' | 'open_shop';
}

export interface RpgWalkableBounds {
  /** Leftmost walkable edge in % of the artwork width (2..94). */
  minX: number;
  /** Rightmost walkable edge in % of the artwork width (6..98). */
  maxX: number;
  /** Highest (furthest back) walkable footline in % of the artwork height (10..96). */
  minY: number;
  /** Lowest (closest foreground) walkable footline in % of the artwork height (14..98). */
  maxY: number;
}

export interface LocationZoneDefinition {
  id: string;
  name: string;
  subtitle: string;
  /** Center horizontal percentage on the panoramic backdrop (0..100). */
  focusX: number;
  /** Center vertical percentage on the panoramic backdrop (0..100). */
  focusY: number;
  /** Camera zoom factor when focused on this zone (e.g., 1.95). */
  zoom: number;
  /** Optional dedicated scene backdrop shown after zooming into this segment (replaces panorama). */
  backdropUrl?: string;
  /** Virtual walkable floor/road bounds for hero, companions, and NPCs inside this segment (% of artwork). */
  walkableBounds?: RpgWalkableBounds;
  /** Clickable building region on the full panorama (percentages 0..100). */
  hotspot: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  /** Optional street doorway X position (%) where the hero walks to enter this zone on a 2D scrollable map. */
  entryX?: number;
  /** Optional street doorway Y position (%) where the hero walks to enter this zone on a 2D scrollable map. */
  entryY?: number;
  /** Optional corner side for the interior return exit door (defaults to 'left'). */
  exitCorner?: 'left' | 'right';
  /** Optional parent zone ID when this zone is entered from another sub-zone rather than the main overview panorama. */
  parentZoneId?: string;
  /** Optional doorway button position (%) inside the parent zone when parentZoneId is set. */
  parentDoorPosition?: { x: number; y: number };
  /** Interactive world NPC IDs (from RPG_NPC_LIST) stationed in this zone. */
  npcIds: readonly string[];
  /** Optional enemy IDs associated with this zone (auto-focuses camera during combat). */
  enemyIds?: readonly string[];
  /** Extra townsfolk sprites who appear in this zone with atmospheric dialogue. */
  ambientNpcs?: readonly LocationAmbientNpc[];
  /** Optional quest ID that must be completed before this sub-zone becomes visible and accessible. */
  requiredCompletedQuestId?: string;
}

export interface LocationOverviewPortal {
  targetLocationId: string;
  label?: string;
  /** Render style: 'hotspot' sits over background architecture (e.g. Castle above Market); 'bottom' renders a bottom-center exit bar. */
  placement?: 'hotspot' | 'bottom';
  hotspot: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  /** Walkable point (%) on the panorama floor the hero walks toward before transitioning. */
  walkTarget?: { x: number; y: number };
}

export interface RpgScrollableLandmark {
  id: string;
  name: string;
  /** Horizontal position in % of the full scrollable map (0..100). */
  x: number;
  /** Vertical position in % of the full scrollable map (0..100). */
  y: number;
}

export interface RpgWalkableObstacle {
  /** Left edge in % of the full scrollable map (0..100). */
  minX: number;
  /** Right edge in % of the full scrollable map (0..100). */
  maxX: number;
  /** Top edge in % of the full scrollable map (0..100). */
  minY: number;
  /** Bottom edge in % of the full scrollable map (0..100). */
  maxY: number;
}

export interface RpgScrollableWorldConfig {
  /** Horizontal canvas size relative to viewport width (e.g. 2.0 = 200%). */
  widthScale: number;
  /** Vertical canvas size relative to viewport height (e.g. 2.0 = 200%). */
  heightScale: number;
  /** Initial hero spawn point (% of full map canvas). */
  spawnX?: number;
  spawnY?: number;
  /** Optional vertical anchor (%) for the road exit back on the left edge. */
  leftExitY?: number;
  /** Optional district landmark markers shown on the map and minimap. */
  landmarks?: readonly RpgScrollableLandmark[];
  /** Impassable rectangular footprints (buildings, walls, bath pools, arena pits, amphitheaters). */
  obstacles?: readonly RpgWalkableObstacle[];
}

export interface LocationDefinition {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  type: RpgLocationType;
  /** Visual marker category displayed on the interactive world map. */
  locationKind: RpgLocationKind;
  /** Declarative coordinates on the interactive 16:9 world map. */
  mapPosition: RpgMapPoint;
  /** Connected neighboring location IDs drawn as cartographic trails on the map. */
  connectedLocationIds: readonly string[];
  recommendedLevel: number;
  minLevel: number;
  backdropUrl: string;
  /** Optional explicit battle arena biome override for hostile combat arenas. */
  arenaBiome?: RpgArenaBiome;
  /** Virtual walkable floor/road bounds for hero, companions, and NPCs on the main panorama (% of artwork). */
  walkableBounds?: RpgWalkableBounds;
  /** Optional large 2D scrollable district where the camera tracks the walking hero horizontally and vertically. */
  scrollableWorld?: RpgScrollableWorldConfig;
  accentHex: string;
  enemyIds: readonly string[];
  npcIds: readonly string[];
  /** Optional interactive panoramic sub-zones with smooth camera zoom and localized NPCs. */
  zones?: readonly LocationZoneDefinition[];
  /** Optional dedicated location-transition portals rendered directly on the overview panorama. */
  overviewPortals?: readonly LocationOverviewPortal[];
  /** Optional custom label for the overview tab in the zone switcher bar (defaults to 'Вся панорама'). */
  overviewTabLabel?: string;
  /** Optional custom label for interior room exit buttons back to the overview (defaults to 'К обзору'). */
  exitCornerLabel?: string;
  /** Marks a private player home so random roaming town NPCs do not wander in uninvited. */
  isPrivateHome?: boolean;
  /** Optional quest ID that must be completed before this location becomes visible and accessible. */
  requiredCompletedQuestId?: string;
  /** Optional quest ID that must be completed before raiding (auto-combat arena) becomes unlocked in this location. */
  raidRequiredCompletedQuestId?: string;
  /** When true, the location only unlocks after the player has entered their Castle at least once. */
  requiresCastleVisited?: boolean;
  /** Passive gold earned per idle tick in peaceful locations (guard duty / tavern errands). */
  peacefulGoldPerTick?: number;
  /** Passive HP restored per idle tick in peaceful locations. */
  peacefulHealPerTick?: number;
}

export interface RpgVoiceProfile {
  model: string;
  voice: string;
  language: string;
  style: string;
}

export interface NpcDefinition {
  id: string;
  name: string;
  roleTitle: string;
  /** Brief character profile / personality summary shown in Eldoria admin panel. */
  description?: string;
  gender?: RpgHeroGender;
  locationId: string;
  /** Optional panoramic sub-zone ID inside `locationId` (e.g. 'tavern', 'market_square'). */
  zoneId?: string;
  /** Explicit default base home location (falls back to `locationId`). */
  homeLocationId?: string;
  /** Explicit default base home zone (falls back to `zoneId`). */
  homeZoneId?: string;
  /** Whether this NPC may roam freely when they have no active duties (defaults to true). */
  canRoam?: boolean;
  spriteKey: string;
  greeting: string;
  /** Optional audio track URL played when talking to this NPC. */
  greetingAudioUrl?: string;
  /** Canonical TTS voice configuration so this character keeps a consistent voice. */
  voiceProfile?: RpgVoiceProfile;
  /** Equipment IDs worn by this NPC so their RPG class is derived by the same rule engine. */
  equippedIds: readonly string[];
  /** Optional RPG equipment IDs sold by this NPC for in-game gold. */
  shopItemIds?: readonly string[];
  /** Optional fatigue-restoring consumables sold by this NPC for in-game gold. */
  shopConsumableIds?: readonly string[];
  /** Whether this NPC offers town inn sleep to restore fatigue and HP. */
  canRest?: boolean;
  /** Whether this NPC can be recruited as a party companion (defaults to true for friendly NPCs). */
  recruitable?: boolean;
  /** Optional quest ID whose completion permanently unlocks recruitment for this NPC. */
  recruitUnlockQuestId?: string;
}

export interface QuestNpcMoveAction {
  npcId: string;
  /** Target location ID, or null to return this NPC to their default home location. */
  locationId: string | null;
  /** Optional sub-zone ID inside the target location. */
  zoneId?: string | null;
  /** Optional temporary greeting while the NPC is stationed at the relocated destination. */
  greeting?: string;
  /** When true (and locationId !== null), permanently updates the NPC's base home for this player. */
  setAsHome?: boolean;
}

export interface NpcPlacementDTO {
  npc_id: string;
  location_id: string;
  zone_id: string | null;
  greeting_override: string | null;
  source: 'manual' | 'quest';
  source_quest_id: string | null;
  updated_at: string;
}

export type NpcDutyReason =
  | 'shop'
  | 'quest_available'
  | 'quest_turn_in'
  | 'quest_active_target'
  | 'manual_placement'
  | 'quest_relocated'
  | 'companion_in_party'
  | 'non_peaceful_home'
  | 'roaming_disabled'
  | (string & {});

export interface NpcHomeDTO {
  npc_id: string;
  home_location_id: string;
  home_zone_id: string | null;
  greeting_override: string | null;
  source_quest_id: string | null;
  updated_at: string;
}

export interface NpcWaypoint {
  x: number;
  y: number;
}

export interface NpcTransitLegDTO {
  location_id: string;
  zone_id: string | null;
  waypoints: NpcWaypoint[];
  start_ms: number;
  end_ms: number;
}

export interface NpcTransitDTO {
  from_location_id: string;
  from_zone_id: string | null;
  to_location_id: string;
  to_zone_id: string | null;
  legs: NpcTransitLegDTO[];
  started_at_ms: number;
  arrives_at_ms: number;
}

export interface NpcJourneyDTO {
  npc_id: string;
  from_location_id: string;
  from_zone_id: string | null;
  to_location_id: string;
  to_zone_id: string | null;
  started_at_ms: number;
}

export type NpcRuntimeMode =
  | 'home'
  | 'roaming'
  | 'in_transit'
  | 'quest_relocated'
  | 'manual_relocated';

export interface NpcRuntimeLocationDTO {
  npc_id: string;
  location_id: string;
  zone_id: string | null;
  home_location_id: string;
  home_zone_id: string | null;
  home_is_overridden: boolean;
  mode: NpcRuntimeMode;
  duties: NpcDutyReason[];
  can_roam: boolean;
  greeting_override: string | null;
  next_move_at_ms: number | null;
  /** Full multi-scene walking route when the NPC is physically travelling. */
  transit?: NpcTransitDTO | null;
  /** Final destination when `mode === 'in_transit'`. */
  destination_location_id?: string | null;
  destination_zone_id?: string | null;
}

export interface QuestStatCheck {
  stat: RpgCheckStatKey;
  /** Target DC rolled against (d20 + stat * 2 + classBonus). */
  dc: number;
  /** Optional class IDs that gain +4 advantage bonus on this check. */
  favoredClasses?: readonly RpgClassId[];
}

export interface QuestRewardBundle {
  xp: number;
  gold: number;
  /** Site currency (е-баллы) awarded upon completion (subject to daily RPG cap). */
  siteCoins: number;
  /** Optional guaranteed RPG equipment template IDs added to the player's RPG inventory. */
  rpgItemIds?: readonly string[];
  /** Optional real site shop/inventory item ID granted to `user_inventory`. */
  siteInventoryItemId?: string;
}

export interface QuestChoice {
  id: string;
  label: string;
  description: string;
  /** Optional stat check. If omitted, choice always succeeds cleanly. */
  check?: QuestStatCheck;
  /** Next stage ID on success, or null to complete the quest. */
  successNextStageId: string | null;
  successNarrative: string;
  /** Bonus multiplier on success (e.g. 1.25 for risky choices). */
  successRewardMultiplier?: number;
  /** Optional NPC movements triggered when this choice succeeds. */
  npcMovesOnSuccess?: readonly QuestNpcMoveAction[];
  /** Next stage ID on failure, or null to complete with partial/fallback outcome. */
  failureNextStageId?: string | null;
  failureNarrative?: string;
  /** HP lost if the stat check fails. */
  failureHpDamage?: number;
  /** Multiplier applied if quest resolves on failure path (default 0.6). */
  failureRewardMultiplier?: number;
  /** Optional NPC movements triggered when this choice fails. */
  npcMovesOnFailure?: readonly QuestNpcMoveAction[];
  /** Launches the quest's configured skirmish encounter immediately when this choice succeeds. */
  triggersSkirmishOnSuccess?: boolean;
  /** Optional location ID to teleport the hero to atomically when this choice succeeds. */
  teleportHeroLocationIdOnSuccess?: string;
}

export type RpgTalismanId =
  | 'rooster'
  | 'ox'
  | 'snake'
  | 'rabbit'
  | 'sheep'
  | 'dragon'
  | 'rat'
  | 'pig'
  | 'horse'
  | 'monkey'
  | 'dog'
  | 'tiger';

export interface RpgTalismanDefinition {
  id: RpgTalismanId;
  order: number;
  name: string;
  animal: string;
  powerName: string;
  accentHex: string;
  buffSummary: string;
  lore: string;
  stats: Partial<RpgStatsBlock>;
}

export interface QuestDialogueLine {
  speaker: string;
  /** Optional catalog NPC ID linked to this dialogue line for portrait & voice resolution. */
  npcId?: string;
  speakerRole?: 'npc' | 'hero' | 'villain' | 'narrator';
  text: string;
  /** Optional audio track URL attached to this dialogue line. */
  audioUrl?: string;
}

export interface QuestStage {
  id: string;
  title: string;
  narrative: string;
  /** Optional location where the hero must be stationed to make this stage's choice. */
  requiredLocationId?: string;
  /** Optional NPC the hero should be meeting (by location) to make this stage's choice. */
  requiredNpcId?: string;
  /** Optional NPC IDs participating in this stage's scene/dialogue. */
  participantNpcIds?: readonly string[];
  /** Optional NPC movements applied automatically when entering this stage. */
  npcMovesOnEnter?: readonly QuestNpcMoveAction[];
  /** Optional comedic/story dialogue exchange displayed before choices. */
  dialogue?: readonly QuestDialogueLine[];
  /** When true, the quest's configured skirmish must be won before choices on this stage can be resolved. */
  requiredSkirmishComplete?: boolean;
  /** When true, the hero must rest until fatigue reaches 0 before this stage's dialogue/choices unlock. */
  requiredFatigueZero?: boolean;
  choices: readonly QuestChoice[];
}

export interface QuestSkirmishConfig {
  id: string;
  title: string;
  arenaId?: string;
  mode: 'sandbox' | 'world';
  /** Fixed enemy template IDs for each round (1..3 rounds, up to 4 enemies per round). */
  waveEnemyIds: readonly (readonly string[])[];
  /** Displays step-by-step interactive skirmish rule modals before Round 1 begins. */
  showTutorial?: boolean;
  /** Resets the player squad's starting fatigue to 0 when Round 1 starts. */
  resetFatigueToZero?: boolean;
  /** Optional NPC movements applied immediately when this skirmish is won. */
  npcMovesOnSkirmishComplete?: readonly QuestNpcMoveAction[];
  /** Optional custom toast/log message displayed when this skirmish is won. */
  victoryNotice?: string;
  /** Optional dedicated battle soundtrack played exclusively for this skirmish encounter. */
  customBgmTrack?: {
    id: string;
    title: string;
    vibe: string;
    url: string;
  };
}

export interface QuestDefinition {
  id: string;
  title: string;
  summary: string;
  npcId: string;
  locationId: string;
  minLevel: number;
  repeatableDaily?: boolean;
  /** Optional storyline identifier (e.g. 'twelve_seals'). */
  storylineId?: 'twelve_seals';
  /** Sequential chapter index inside the storyline (1..25). */
  storylineStep?: number;
  /** Quest ID that must be completed before this quest can be accepted. */
  prerequisiteQuestId?: string;
  /** Multiple quest IDs that must ALL be completed before this quest can be accepted. */
  prerequisiteQuestIds?: readonly string[];
  /** Talisman granted into the hero's active buff slots upon completing this quest. */
  grantsTalismanId?: RpgTalismanId;
  /** Talisman surrendered to the Vault upon completing this quest (removes active buff). */
  submitsTalismanId?: RpgTalismanId;
  /** Withdraws all 12 vaulted talismans into the hero's active buffs upon accepting the finale quest. */
  equipsAllTalismansOnAccept?: boolean;
  /** Seals all 12 talismans back into the Vault upon completing the finale quest. */
  sealsAllTalismansOnComplete?: boolean;
  /** Optional NPC movements applied immediately when this quest is accepted. */
  npcMovesOnAccept?: readonly QuestNpcMoveAction[];
  /** Optional NPC movements applied upon completing this quest (use locationId: null to return home). */
  npcMovesOnComplete?: readonly QuestNpcMoveAction[];
  /** Optional intro dialogue lines displayed when previewing or accepting the quest. */
  introDialogue?: readonly QuestDialogueLine[];
  /** Optional location the hero must travel to before resolving choices. */
  requiredVisitLocationId?: string;
  /** Optional NPC the hero must talk to while the quest is active before resolving choices. */
  requiredTalkNpcId?: string;
  /** Optional number of battles the player must win in `requiredBattleLocationId` (or against `requiredEnemyId`) before resolving choices. */
  requiredKills?: number;
  requiredBattleLocationId?: string;
  /** Optional specific enemy ID to defeat for `requiredKills`. */
  requiredEnemyId?: string;
  /** Optional fixed skirmish encounter linked to this quest (e.g. Aman's backyard tutorial skirmish). */
  skirmishChallenge?: QuestSkirmishConfig;
  /** Optional NPC IDs to automatically recruit into the party on completion (if a slot is free), or unlock for recruitment. */
  autoRecruitNpcIdsOnComplete?: readonly string[];
  /** Optional quest ID to automatically activate immediately upon completing this quest. */
  autoAcceptNextQuestId?: string;
  /** Optional post-completion reset applied atomically when this quest finishes (e.g. finale reset before Castle life). */
  postCompleteHeroReset?: {
    clearUnequippedInventory?: boolean;
    setLevel?: number;
    setGold?: number;
  };
  initialStageId: string;
  stages: Readonly<Record<string, QuestStage>>;
  rewards: QuestRewardBundle;
}

export interface RpgInventoryItemDTO {
  instance_id: string;
  template_id: string;
  item_kind: 'equipment' | 'consumable';
  equipped_slot: EquipmentSlot | null;
  /** Non-null when this inventory item is currently equipped by a recruited party companion. */
  companion_npc_id: string | null;
  acquired_at: string;
  template: EquipmentTemplate | null;
  consumable: RpgConsumableTemplate | null;
}

export interface RpgCompanionEquippedSlotDTO {
  slot: EquipmentSlot;
  template: EquipmentTemplate | null;
  /** Non-null when this slot holds a player-owned inventory item; null when using the NPC's default base gear. */
  instance_id: string | null;
  is_default: boolean;
}

export interface RpgCompanionDTO {
  npc_id: string;
  slot_index: number;
  name: string;
  role_title: string;
  sprite_key: string;
  gender: RpgHeroGender;
  level: number;
  hp: number;
  max_hp: number;
  is_knocked_out: boolean;
  class_id: RpgClassId;
  class_info: RpgClassDefinition;
  stats: RpgStatsBlock;
  equipped: Record<EquipmentSlot, RpgCompanionEquippedSlotDTO>;
  recruited_at: string;
}

export interface RpgCompanionCombatActionDTO {
  npc_id: string;
  name: string;
  kind: 'attack' | 'crit' | 'heal';
  amount: number;
}

export interface RpgActiveFatigueBuffDTO {
  id: string;
  name: string;
  max_fatigue_bonus: number;
  expires_at_ms: number;
  remaining_ms: number;
}

export interface IdleRpgFatigueSettingsDTO {
  base_fatigue: number;
  dialogue_cost: number;
  quest_cost: number;
  battle_cost: number;
  trade_cost: number;
  sleep_duration_minutes: number;
  idle_recovery_per_tick: number;
  idle_recovery_cap_pct: number;
  updated_by_username: string | null;
  updated_at: string | null;
}

export interface ActiveQuestProgressDTO {
  quest_id: string;
  stage_id: string;
  kills_done: number;
  kills_required: number;
  visited_location_ids: string[];
  talked_npc_ids: string[];
  skirmish_completed?: boolean;
  rested_to_zero?: boolean;
  accepted_at: string;
  last_outcome: QuestCheckOutcomeDTO | null;
}

export interface QuestCheckOutcomeDTO {
  choice_label: string;
  passed: boolean;
  stat: RpgCheckStatKey | null;
  roll: number | null;
  stat_bonus: number | null;
  class_bonus: number | null;
  total: number | null;
  dc: number | null;
  narrative: string;
  hp_lost: number;
}

export interface QuestCompletionRewardDTO {
  quest_id: string;
  quest_title: string;
  xp_gained: number;
  gold_gained: number;
  site_coins_awarded: number;
  site_coins_capped: boolean;
  leveled_up: boolean;
  new_level: number;
  rpg_items_awarded: EquipmentTemplate[];
  site_item_awarded: {
    item_id: string;
    name: string;
    quantity: number;
  } | null;
  talisman_granted?: RpgTalismanId | null;
  talisman_submitted?: RpgTalismanId | null;
  auto_recruited_companions?: { npc_id: string; name: string }[];
  unlocked_recruit_companions?: { npc_id: string; name: string }[];
  outcome: QuestCheckOutcomeDTO;
}

export type RpgCombatEffectType = 'buff' | 'debuff';

export interface RpgCombatEffectDTO {
  id: string;
  name: string;
  type: RpgCombatEffectType;
  target: 'hero' | 'enemy';
  description: string;
  remaining_ticks: number;
  damage_pct?: number;
  defense_pct?: number;
  crit_flat?: number;
  dot_damage?: number;
  hot_heal?: number;
}

export interface RpgActiveCombatDTO {
  enemy_id: string;
  enemy_name: string;
  enemy_level: number;
  enemy_sprite_key: string;
  enemy_is_boss: boolean;
  enemy_hp: number;
  enemy_max_hp: number;
  round: number;
  hero_effects: RpgCombatEffectDTO[];
  enemy_effects: RpgCombatEffectDTO[];
  last_companion_actions?: RpgCompanionCombatActionDTO[];
}

export interface RpgLogEntryDTO {
  id: string;
  timestamp: string;
  kind: 'combat' | 'buff' | 'debuff' | 'loot' | 'quest' | 'level' | 'travel' | 'system';
  text: string;
}

export interface IdleSummaryReportDTO {
  ticks_processed: number;
  elapsed_seconds: number;
  battles_won: number;
  battles_lost: number;
  xp_gained: number;
  gold_gained: number;
  items_found: EquipmentTemplate[];
  healed_hp: number;
  retreated_to_town: boolean;
  exhausted_in_combat?: boolean;
  woke_up_from_sleep?: boolean;
}

export interface IdleRpgHeroDTO {
  character_created: boolean;
  character_name: string;
  gender: RpgHeroGender;
  backstory_id: RpgBackstoryId;
  backstory_info: RpgBackstoryDefinition;
  level: number;
  xp: number;
  xp_to_next: number;
  hp: number;
  max_hp: number;
  fatigue: number;
  max_fatigue: number;
  is_exhausted: boolean;
  is_sleeping: boolean;
  sleep_started_at_ms: number | null;
  sleep_ends_at_ms: number | null;
  sleep_remaining_ms: number;
  active_fatigue_buffs: RpgActiveFatigueBuffDTO[];
  gold: number;
  location_id: string;
  in_battle_arena: boolean;
  location_arena_id: string | null;
  class_id: RpgClassId;
  class_info: RpgClassDefinition;
  stats: RpgStatsBlock;
  battles_won: number;
  quests_completed_count: number;
  held_talisman_ids: RpgTalismanId[];
  vaulted_talisman_ids: RpgTalismanId[];
  site_coins_earned_today: number;
  site_coins_daily_limit: number;
  coins_balance: number;
  castle_visited: boolean;
  castle_unlocked?: boolean;
}

export interface QuestEffectiveSiteRewardDTO {
  site_coins: number;
  site_inventory_item_id: string | null;
  site_inventory_item_name: string | null;
}

export interface AdminRpgQuestRewardDTO {
  quest_id: string;
  title: string;
  summary: string;
  npc_id: string;
  npc_name: string;
  location_id: string;
  location_name: string;
  min_level: number;
  repeatable_daily: boolean;
  storyline_id: 'twelve_seals' | null;
  storyline_step: number | null;
  default_site_coins: number;
  default_site_inventory_item_id: string | null;
  site_coins: number;
  site_inventory_item_id: string | null;
  site_inventory_item_name: string | null;
  site_inventory_item_eligible: boolean;
  is_customized: boolean;
  updated_by_username: string | null;
  updated_at: string | null;
}

export interface AdminRpgRewardEligibleItemDTO {
  id: string;
  name: string;
  category: string;
  icon_key: string;
  icon_url: string | null;
  is_active: boolean;
  sell_price: number;
}

export interface IdleRpgSiteCoinsLimitSettingsDTO {
  daily_limit: number;
  default_daily_limit: number;
  updated_by_username: string | null;
  updated_at: string | null;
}

export interface AdminRpgQuestRewardsResponseDTO {
  quests: AdminRpgQuestRewardDTO[];
  eligible_items: AdminRpgRewardEligibleItemDTO[];
  site_coins_limit_settings: IdleRpgSiteCoinsLimitSettingsDTO;
}

export type IdleRpgEntityType =
  | 'location'
  | 'npc'
  | 'enemy'
  | 'equipment'
  | 'consumable'
  | 'quest';

export type IdleRpgEntityOrigin = 'builtin' | 'overridden' | 'custom';

export interface IdleRpgWorldRegistryDTO {
  locations: LocationDefinition[];
  npcs: NpcDefinition[];
  enemies: EnemyDefinition[];
  equipment: EquipmentTemplate[];
  consumables: RpgConsumableTemplate[];
  quests: QuestDefinition[];
  entity_origins: Record<IdleRpgEntityType, Record<string, IdleRpgEntityOrigin>>;
}

export type CastleMaterialId = 'wood' | 'metal' | 'stone' | 'luxury';

export type CastleMaterialsStockDTO = Record<CastleMaterialId, number>;

export type CastleRoomConstructionStatus = 'locked' | 'available' | 'building' | 'built';

export interface CastleRoomProgressDTO {
  room_id: string;
  status: CastleRoomConstructionStatus;
  started_at_ms: number | null;
  completes_at_ms: number | null;
  remaining_ms: number;
  built_at: string | null;
}

export interface CastleActiveBuildDTO {
  room_id: string;
  started_at_ms: number;
  completes_at_ms: number;
  remaining_ms: number;
  duration_ms: number;
}

export interface CastleConstructionStateDTO {
  materials: CastleMaterialsStockDTO;
  unlocked_room_ids: string[];
  built_room_ids: string[];
  rooms: CastleRoomProgressDTO[];
  active_build: CastleActiveBuildDTO | null;
}

export interface IdleRpgStateDTO {
  hero: IdleRpgHeroDTO;
  /** Recruited party companions who travel and fight alongside the hero. */
  companions: RpgCompanionDTO[];
  /** Maximum number of companions allowed in the active party. */
  max_companions: number;
  fatigue_settings: IdleRpgFatigueSettingsDTO;
  active_combat: RpgActiveCombatDTO | null;
  inventory: RpgInventoryItemDTO[];
  active_quests: ActiveQuestProgressDTO[];
  completed_quest_ids: string[];
  daily_completed_quest_ids: string[];
  quest_rewards: Record<string, QuestEffectiveSiteRewardDTO>;
  /** Per-player dynamic NPC placements triggered by quests or manual relocations. */
  npc_placements: Record<string, NpcPlacementDTO>;
  /** Per-player persistent base home overrides changed through quests or storylines. */
  npc_homes?: Record<string, NpcHomeDTO>;
  /** Authoritative effective NPC positions (home, roaming, or relocated) with active duties. */
  npc_runtime?: Record<string, NpcRuntimeLocationDTO>;
  /** Per-player sequential castle room construction progress and material warehouse stock. */
  castle: CastleConstructionStateDTO;
  recent_log: RpgLogEntryDTO[];
  idle_report: IdleSummaryReportDTO | null;
  server_time_ms: number;
  tick_interval_ms: number;
}

export const RPG_RARITY_META: Record<
  RpgRarity,
  { label: string; textClass: string; borderClass: string; bgClass: string; hex: string }
> = {
  common: {
    label: 'Обычный',
    textClass: 'text-[#CBD5E1]',
    borderClass: 'border-[#64748B]/50',
    bgClass: 'bg-[#1E293B]/60',
    hex: '#94A3B8',
  },
  uncommon: {
    label: 'Необычный',
    textClass: 'text-[#4ADE80]',
    borderClass: 'border-[#22C55E]/55',
    bgClass: 'bg-[#112A1D]/65',
    hex: '#22C55E',
  },
  rare: {
    label: 'Редкий',
    textClass: 'text-[#60A5FA]',
    borderClass: 'border-[#3B82F6]/60',
    bgClass: 'bg-[#12223A]/65',
    hex: '#3B82F6',
  },
  epic: {
    label: 'Эпический',
    textClass: 'text-[#C084FC]',
    borderClass: 'border-[#A855F7]/65',
    bgClass: 'bg-[#26143B]/65',
    hex: '#A855F7',
  },
  legendary: {
    label: 'Легендарный',
    textClass: 'text-[#FBBF24]',
    borderClass: 'border-[#F59E0B]/75',
    bgClass: 'bg-[#33220B]/70',
    hex: '#F59E0B',
  },
};

export const EQUIPMENT_SLOT_LABELS: Record<EquipmentSlot, string> = {
  weapon: 'Оружие',
  offhand: 'Левая рука',
  armor: 'Броня',
  helm: 'Шлем',
  accessory: 'Амулет',
};

export const EQUIPMENT_SLOT_ORDER: readonly EquipmentSlot[] = [
  'weapon',
  'offhand',
  'armor',
  'helm',
  'accessory',
];

export const RPG_STAT_LABELS: Record<RpgStatKey, string> = {
  damage: 'Урон',
  defense: 'Защита',
  maxHp: 'Здоровье',
  maxFatigue: 'Усталость',
  critChance: 'Крит %',
  strength: 'Сила',
  agility: 'Ловкость',
  intellect: 'Интеллект',
  charisma: 'Харизма',
};

export const RPG_LOCATION_KIND_META: Record<
  RpgLocationKind,
  { label: string; pluralLabel: string; accentHex: string; textClass: string }
> = {
  town: {
    label: 'Мирный город',
    pluralLabel: 'Мирные города',
    accentHex: '#4ADE80',
    textClass: 'text-[#4ADE80]',
  },
  wilds: {
    label: 'Локация',
    pluralLabel: 'Локации',
    accentHex: '#FBBF24',
    textClass: 'text-[#FBBF24]',
  },
  dungeon: {
    label: 'Подземелье',
    pluralLabel: 'Подземелья',
    accentHex: '#FB7185',
    textClass: 'text-[#FB7185]',
  },
};

export interface TavernPatronDTO {
  user_id: number;
  username: string;
  character_name: string;
  gender: RpgHeroGender;
  level: number;
  class_id: RpgClassId;
  class_name: string;
  class_accent_hex: string;
  battles_won: number;
  quests_completed_count: number;
  equipped_weapon_name: string | null;
  location_name: string;
  has_hero: boolean;
  table_slot: 0 | 1 | 2;
  toast_line: string;
}

export interface TavernPatronsResponseDTO {
  patrons: TavernPatronDTO[];
  total_other_players: number;
}

export interface EldoriaAudioUploadResponseDTO {
  id: string;
  url: string;
  content_type: string;
  size_bytes: number;
}

export type BlackjackSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type BlackjackRank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export interface BlackjackCardDTO {
  id: string;
  suit: BlackjackSuit;
  rank: BlackjackRank;
  hidden?: boolean;
}

export type BlackjackRoundStatus = 'idle' | 'player_turn' | 'resolved';
export type BlackjackOutcome =
  | 'blackjack'
  | 'win'
  | 'dealer_bust'
  | 'bust'
  | 'lose'
  | 'push'
  | null;
export type CastleBlackjackAction = 'hit' | 'stand' | 'double';

export interface CastleBlackjackHandDTO {
  hand_id: string | null;
  status: BlackjackRoundStatus;
  bet: number;
  player_cards: BlackjackCardDTO[];
  dealer_cards: BlackjackCardDTO[];
  player_total: number;
  player_soft: boolean;
  dealer_total: number;
  dealer_soft: boolean;
  can_hit: boolean;
  can_stand: boolean;
  can_double: boolean;
  outcome: BlackjackOutcome;
  payout: number;
  net_delta: number;
  min_bet: number;
  max_bet: number;
  hands_played: number;
  hands_won: number;
  net_session_gold: number;
}

export interface CastleBlackjackResponseDTO {
  hand: CastleBlackjackHandDTO;
  state: IdleRpgStateDTO;
  quest_clue_awarded?: NyQuestClueDTO | null;
}

export type RunicSlotSymbolId = 'sword' | 'potion' | 'chest' | 'skull' | 'rune';

export type RunicSlotOutcome =
  | 'jackpot'
  | 'big_win'
  | 'win'
  | 'small_win'
  | 'skull_curse'
  | 'lose'
  | null;

export interface CastleSlotsSpinDTO {
  spin_id: string | null;
  reels: [RunicSlotSymbolId, RunicSlotSymbolId, RunicSlotSymbolId];
  bet: number;
  outcome: RunicSlotOutcome;
  combo_label: string | null;
  multiplier: number;
  payout: number;
  net_delta: number;
  min_bet: number;
  max_bet: number;
  spins_played: number;
  spins_won: number;
  biggest_win: number;
  net_session_gold: number;
}

export interface CastleSlotsResponseDTO {
  spin: CastleSlotsSpinDTO;
  state: IdleRpgStateDTO;
  quest_clue_awarded?: NyQuestClueDTO | null;
}

export type DicePokerDieValue = 1 | 2 | 3 | 4 | 5 | 6;

export type DicePokerHandRank =
  | 'high_card'
  | 'one_pair'
  | 'two_pairs'
  | 'three_of_a_kind'
  | 'five_high_straight'
  | 'six_high_straight'
  | 'full_house'
  | 'four_of_a_kind'
  | 'five_of_a_kind';

export interface DicePokerHandEvalDTO {
  rank: DicePokerHandRank;
  rank_score: number;
  label: string;
  tiebreakers: number[];
  scoring_indices: number[];
}

export type DicePokerPhase = 'idle' | 'player_reroll' | 'resolved';
export type DicePokerOutcome = 'poker_win' | 'quads_win' | 'win' | 'draw' | 'lose' | null;

export interface CastleDicePokerRoundDTO {
  round_id: string | null;
  phase: DicePokerPhase;
  bet: number;
  player_dice: DicePokerDieValue[];
  snezhok_dice: DicePokerDieValue[];
  player_hand: DicePokerHandEvalDTO | null;
  snezhok_hand: DicePokerHandEvalDTO | null;
  player_rerolled_indices: number[];
  snezhok_rerolled_indices: number[];
  outcome: DicePokerOutcome;
  multiplier: number;
  payout: number;
  net_delta: number;
  min_bet: number;
  max_bet: number;
  rounds_played: number;
  rounds_won: number;
  net_session_gold: number;
}

export interface CastleDicePokerResponseDTO {
  round: CastleDicePokerRoundDTO;
  state: IdleRpgStateDTO;
  quest_clue_awarded?: NyQuestClueDTO | null;
}

export interface AdminRpgPlayerSummaryDTO {
  user_id: number;
  username: string;
  role: 'user' | 'premium' | 'admin';
  is_active: boolean;
  character_created: boolean;
  character_name: string;
  gender: RpgHeroGender;
  class_id: RpgClassId;
  class_name: string;
  class_accent_hex: string;
  level: number;
  hp: number;
  max_hp: number;
  fatigue: number;
  max_fatigue: number;
  is_sleeping: boolean;
  in_battle_arena: boolean;
  gold: number;
  location_id: string;
  location_name: string;
  battles_won: number;
  quests_completed_count: number;
  active_quests_count: number;
  companions_count: number;
  inventory_count: number;
  materials: CastleMaterialsStockDTO;
  built_rooms_count: number;
  site_coins_earned_today: number;
  coins_balance: number;
  updated_at: string | null;
}

export interface AdminRpgPlayerActiveQuestDTO extends ActiveQuestProgressDTO {
  title: string;
  npc_name: string;
}

export interface AdminRpgPlayerCompletedQuestDTO {
  quest_id: string;
  title: string;
  completed_date: string | null;
  repeatable_daily: boolean;
}

export interface AdminRpgPlayerStatisticsDTO {
  battles_won: number;
  quests_completed_count: number;
  unique_quests_completed: number;
  active_quests_count: number;
  daily_quests_completed_today: number;
  site_coins_earned_today: number;
  site_coins_daily_limit: number;
  coins_balance: number;
  total_equipment_count: number;
  total_consumables_count: number;
  equipped_items_count: number;
  companions_count: number;
  held_talismans_count: number;
  vaulted_talismans_count: number;
  built_castle_rooms_count: number;
  total_castle_materials: number;
}

export interface AdminRpgPlayerDetailDTO {
  user: {
    id: number;
    username: string;
    role: 'user' | 'premium' | 'admin';
    is_active: boolean;
  };
  hero: IdleRpgHeroDTO;
  location_name: string;
  inventory: RpgInventoryItemDTO[];
  companions: RpgCompanionDTO[];
  castle: CastleConstructionStateDTO;
  active_quests: AdminRpgPlayerActiveQuestDTO[];
  completed_quests: AdminRpgPlayerCompletedQuestDTO[];
  statistics: AdminRpgPlayerStatisticsDTO;
  recent_log: RpgLogEntryDTO[];
  created_at: string | null;
  updated_at: string | null;
  last_tick_at_ms: number;
  server_time_ms: number;
}


