import type {
  DicePokerDieValue,
  DicePokerHandEvalDTO,
  DicePokerHandRank,
  DicePokerOutcome,
} from '../types/idleRpg.ts';

export const CASTLE_DICE_POKER_BACKDROP =
  '/src/assets/images/castle_dice_poker_table_1798028608764.webp';

export interface DicePokerComboGuideRow {
  rank: DicePokerHandRank;
  title: string;
  example: string;
  note?: string;
}

export const DICE_POKER_COMBO_GUIDE: readonly DicePokerComboGuideRow[] = [
  { rank: 'five_of_a_kind', title: 'Покер (5 одинаковых)', example: '6·6·6·6·6', note: 'Победа ×2.4' },
  { rank: 'four_of_a_kind', title: 'Каре (4 одинаковых)', example: '5·5·5·5·2', note: 'Победа ×2.1' },
  { rank: 'full_house', title: 'Фулл-хаус (3 + 2)', example: '4·4·4·2·2', note: 'Победа ×1.85' },
  { rank: 'six_high_straight', title: 'Большой стрит', example: '2·3·4·5·6', note: 'Победа ×1.85' },
  { rank: 'five_high_straight', title: 'Малый стрит', example: '1·2·3·4·5', note: 'Победа ×1.85' },
  { rank: 'three_of_a_kind', title: 'Тройка (Сет)', example: '3·3·3·6·1', note: 'Победа ×1.85' },
  { rank: 'two_pairs', title: 'Две пары', example: '5·5·2·2·6', note: 'Победа ×1.85' },
  { rank: 'one_pair', title: 'Пара', example: '4·4·6·3·1', note: 'Победа ×1.85' },
  { rank: 'high_card', title: 'Старшая кость', example: '6·4·3·2·1', note: 'Победа ×1.85' },
];

export function evaluateDicePokerHand(
  dice: readonly DicePokerDieValue[]
): DicePokerHandEvalDTO {
  const counts = new Map<number, number[]>();
  dice.forEach((val, idx) => {
    const arr = counts.get(val) ?? [];
    arr.push(idx);
    counts.set(val, arr);
  });

  // Sort groups by count descending, then die face descending
  const groups = Array.from(counts.entries())
    .map(([val, indices]) => ({ val, count: indices.length, indices }))
    .sort((a, b) => b.count - a.count || b.val - a.val);

  const uniqueVals = Array.from(counts.keys()).sort((a, b) => a - b);
  const allIndices = [0, 1, 2, 3, 4];

  if (groups[0]?.count === 5) {
    return {
      rank: 'five_of_a_kind',
      rank_score: 8,
      label: `Покер на «${groups[0].val}»`,
      tiebreakers: [groups[0].val],
      scoring_indices: allIndices,
    };
  }

  if (groups[0]?.count === 4) {
    return {
      rank: 'four_of_a_kind',
      rank_score: 7,
      label: `Каре из «${groups[0].val}»`,
      tiebreakers: [groups[0].val, groups[1]?.val ?? 0],
      scoring_indices: groups[0].indices,
    };
  }

  if (groups[0]?.count === 3 && groups[1]?.count === 2) {
    return {
      rank: 'full_house',
      rank_score: 6,
      label: `Фулл-хаус (${groups[0].val} и ${groups[1].val})`,
      tiebreakers: [groups[0].val, groups[1].val],
      scoring_indices: allIndices,
    };
  }

  if (
    uniqueVals.length === 5 &&
    uniqueVals[0] === 2 &&
    uniqueVals[4] === 6
  ) {
    return {
      rank: 'six_high_straight',
      rank_score: 5,
      label: 'Большой стрит (2–6)',
      tiebreakers: [6],
      scoring_indices: allIndices,
    };
  }

  if (
    uniqueVals.length === 5 &&
    uniqueVals[0] === 1 &&
    uniqueVals[4] === 5
  ) {
    return {
      rank: 'five_high_straight',
      rank_score: 4,
      label: 'Малый стрит (1–5)',
      tiebreakers: [5],
      scoring_indices: allIndices,
    };
  }

  if (groups[0]?.count === 3) {
    const kickers = groups
      .slice(1)
      .map((g) => g.val)
      .sort((a, b) => b - a);
    return {
      rank: 'three_of_a_kind',
      rank_score: 3,
      label: `Тройка «${groups[0].val}»`,
      tiebreakers: [groups[0].val, ...kickers],
      scoring_indices: groups[0].indices,
    };
  }

  if (groups[0]?.count === 2 && groups[1]?.count === 2) {
    const kicker = groups[2]?.val ?? 0;
    return {
      rank: 'two_pairs',
      rank_score: 2,
      label: `Две пары (${groups[0].val} и ${groups[1].val})`,
      tiebreakers: [groups[0].val, groups[1].val, kicker],
      scoring_indices: [...groups[0].indices, ...groups[1].indices],
    };
  }

  if (groups[0]?.count === 2) {
    const kickers = groups
      .slice(1)
      .map((g) => g.val)
      .sort((a, b) => b - a);
    return {
      rank: 'one_pair',
      rank_score: 1,
      label: `Пара «${groups[0].val}»`,
      tiebreakers: [groups[0].val, ...kickers],
      scoring_indices: groups[0].indices,
    };
  }

  const sortedDesc = [...dice].sort((a, b) => b - a);
  return {
    rank: 'high_card',
    rank_score: 0,
    label: `Старшая кость «${sortedDesc[0]}»`,
    tiebreakers: sortedDesc,
    scoring_indices: [dice.indexOf(sortedDesc[0])],
  };
}

/** Returns > 0 if hand A beats hand B, < 0 if B beats A, 0 on exact tie. */
export function compareDicePokerHands(
  a: DicePokerHandEvalDTO,
  b: DicePokerHandEvalDTO
): number {
  if (a.rank_score !== b.rank_score) {
    return a.rank_score - b.rank_score;
  }
  const len = Math.max(a.tiebreakers.length, b.tiebreakers.length);
  for (let i = 0; i < len; i += 1) {
    const va = a.tiebreakers[i] ?? 0;
    const vb = b.tiebreakers[i] ?? 0;
    if (va !== vb) {
      return va - vb;
    }
  }
  return 0;
}

/**
 * Smart Witcher-style AI for Snezhok's second roll:
 * Keeps strong hands, chases Full House / Quads / Poker on pairs & triples,
 * and chases straights when 4 consecutive faces are already on the board.
 */
export function chooseSnezhokDiceRerollIndices(
  dice: readonly DicePokerDieValue[],
  playerFinalHand: DicePokerHandEvalDTO
): number[] {
  const myHand = evaluateDicePokerHand(dice);
  // Never throw away a hand that is already beating the player's final hand
  if (compareDicePokerHands(myHand, playerFinalHand) > 0) return [];
  if (myHand.rank === 'five_of_a_kind') return [];

  const allIdx = [0, 1, 2, 3, 4];
  const keepSet = new Set<number>();

  if (
    myHand.rank === 'four_of_a_kind' ||
    myHand.rank === 'three_of_a_kind' ||
    myHand.rank === 'one_pair'
  ) {
    myHand.scoring_indices.forEach((i) => keepSet.add(i));
    return allIdx.filter((i) => !keepSet.has(i));
  }

  if (myHand.rank === 'two_pairs') {
    // Against Full House / Quads / Poker, keeping only the higher pair gives a shot at Quads or higher Full House
    if (playerFinalHand.rank_score >= 6) {
      const counts = new Map<number, number[]>();
      dice.forEach((v, idx) => {
        const arr = counts.get(v) ?? [];
        arr.push(idx);
        counts.set(v, arr);
      });
      let bestPairVal = 0;
      let bestPairIndices: number[] = [];
      for (const [val, idxs] of counts.entries()) {
        if (idxs.length === 2 && val > bestPairVal) {
          bestPairVal = val;
          bestPairIndices = idxs;
        }
      }
      bestPairIndices.forEach((i) => keepSet.add(i));
      return allIdx.filter((i) => !keepSet.has(i));
    }
    myHand.scoring_indices.forEach((i) => keepSet.add(i));
    return allIdx.filter((i) => !keepSet.has(i));
  }

  if (myHand.rank === 'full_house') {
    // Losing to a stronger full house / quads / poker -> keep the triple and chase quads/higher full house
    const counts = new Map<number, number[]>();
    dice.forEach((v, idx) => {
      const arr = counts.get(v) ?? [];
      arr.push(idx);
      counts.set(v, arr);
    });
    for (const idxs of counts.values()) {
      if (idxs.length === 3) {
        idxs.forEach((i) => keepSet.add(i));
      }
    }
    return allIdx.filter((i) => !keepSet.has(i));
  }

  if (myHand.rank === 'five_high_straight' || myHand.rank === 'six_high_straight') {
    const maxVal = Math.max(...dice);
    const keepIdx = dice.indexOf(maxVal as DicePokerDieValue);
    if (keepIdx >= 0) keepSet.add(keepIdx);
    return allIdx.filter((i) => !keepSet.has(i));
  }

  // High card: chase 4-card straight only if a straight can beat/tie the player's hand
  if (playerFinalHand.rank_score <= 5) {
    const windows: readonly number[][] = [
      [2, 3, 4, 5],
      [3, 4, 5, 6],
      [1, 2, 3, 4],
    ];
    for (const win of windows) {
      const matchedIdx: number[] = [];
      for (const face of win) {
        const idx = dice.findIndex((d, i) => d === face && !matchedIdx.includes(i));
        if (idx !== -1) matchedIdx.push(idx);
      }
      if (matchedIdx.length === 4) {
        matchedIdx.forEach((i) => keepSet.add(i));
        return allIdx.filter((i) => !keepSet.has(i));
      }
    }
  }

  // Otherwise keep the single highest die if it's 5 or 6, reroll the rest
  const bestFace = Math.max(...dice);
  if (bestFace >= 5) {
    keepSet.add(dice.indexOf(bestFace as DicePokerDieValue));
  }
  return allIdx.filter((i) => !keepSet.has(i));
}

export type DicePokerSnezhokMood =
  | 'idle'
  | 'roll1'
  | 'rerolling'
  | 'poker_win'
  | 'win'
  | 'lose'
  | 'draw'
  | 'tease';

const SNEZHOK_DICE_QUIPS: Readonly<Record<DicePokerSnezhokMood, readonly string[]>> = {
  idle: [
    'О-о-о, кости! Старая добрая забава всех трактиров Элдории. Ставь золотые и тряси стаканчик, хозяин!',
    'Пять костей, два броска и никакой магии… ну, кроме моего обаяния! Готов раскинуть партию в покер на костях?',
    'Деревянный лоток протёрт, кости тёплые от камина. Посмотрим, чей бросок сегодня звонче!',
    'В костях всё просто: собери комбинацию старше моей — и забирай выигрыш ×1.85. А за Каре и Покер я накину бонус до ×2.4… если сможешь, хи-хи!',
  ],
  roll1: [
    'Хм-м, любопытный бросок! Ну давай, думай, какие кости оставишь, а какие отправишь на переброс!',
    'Ого, смотри-ка на мои кости и не моргай! Решай, герой — рискуешь перебросить или уже боишься?',
    'Неплохо стукнули! Выбирай кости для второго броска — а я пока прикину, как тебя красиво обыграть.',
    'Тик-так, хозяин! Можешь оставить всё как есть или перебросить хоть все пять — я и так, и так справлюсь!',
    'Ой, я прямо вижу, как ты прищурился! Перебрасывай смелее, кости любят отчаянных!',
  ],
  rerolling: [
    'Стучи-стучи, косточка! Шестёрки ко мне, единички — хозяину!',
    'Полетели! Держи шляпу — сейчас решим, кто оплачивает сегодняшний ужин!',
    'Крутятся, прыгают! Ну же, родненькие, не подведите горничную!',
    'Ох, какой звон по дереву! Сейчас вскроем комбинации!',
  ],
  poker_win: [
    'ЧТО?! КАРЕ ИЛИ ПОКЕР?! Ты эти кости свинцом залил, пока я на кухне была?! Немедленно проверю!',
    'МАМОЧКИ МОИ! Все кости в ряд легли! Я так не играю… ладно, забирай свой огромный куш, везунчик!',
    'Да ну тебя! Как можно ТАКОЕ выбросить со второго раза?! Признавайся, ты продал душу богу трактиров!',
  ],
  win: [
    'Хмф! Ну вот, опять перебил мою комбинацию… ладно, твоя взяла, забирай золото!',
    'Ой, коварный хозяин! Вытянул-таки победный бросок на самом флажке! Ещё партию — я отыграюсь!',
    'Неплохо-неплохо, глаза у меня даже округлились! Но в следующем раунде мои кости тебе отомстят!',
    'Красиво сработано, спорить не стану. Только не убирай монеты далеко — реванш ждёт!',
  ],
  lose: [
    'ХА! Мои кости старше! Звени, золотишко, переезжай в мой кармашек!',
    'Ай-яй-яй, не те грани выпали, хозяин! Надо было перебросить вон ту косточку… или вообще все, хи-хи!',
    'Снежок снова на коне! Приятно играть с таким щедрым лордом замка!',
    'Ну ничего, в следующий раз точно выпадет Покер… или снова моя победа, хе-хе!',
    'Кости не обманешь! Хотя я им перед партией шепнула пару ласковых слов — видимо, сработало!',
  ],
  draw: [
    'Ровно вровень?! Да мы с тобой прямо мыслим одинаково, хозяин! Ставка обратно — переигрываем!',
    'Ничья до последней точки! Даже кости не смогли выбрать, кто из нас хитрее!',
    'Ого, точное совпадение! Забирай свои монеты назад и кидай ещё раз — победитель должен быть один!',
  ],
  tease: [
    'Не подглядывай в мой стаканчик — я ещё даже не сжульничала! Шучу-шучу, играю честно!',
    'Знаешь секрет Покера на костях? Главное — дуть на кубики с очень серьёзным лицом. Мне помогает!',
    'Если выпадет пять единиц — я расхохочусь так, что в банях стёкла запотеют!',
    'На мои кости не дуй, дуй на свои! Мои и так прекрасно знают, как выбивать золото из хозяина!',
  ],
};

export const SNEZHOK_DICE_QUIP_AUDIO_URLS: Readonly<
  Record<DicePokerSnezhokMood, readonly (string | null)[]>
> = {
  idle: [
    '/assets/audio/castle_snezhok/dice_idle_01.ogg',
    '/assets/audio/castle_snezhok/dice_idle_02.ogg',
    '/assets/audio/castle_snezhok/dice_idle_03.ogg',
    '/assets/audio/castle_snezhok/dice_idle_04.ogg',
  ],
  roll1: [
    '/assets/audio/castle_snezhok/dice_roll1_01.ogg',
    '/assets/audio/castle_snezhok/dice_roll1_02.ogg',
    '/assets/audio/castle_snezhok/dice_roll1_03.ogg',
    '/assets/audio/castle_snezhok/dice_roll1_04.ogg',
    '/assets/audio/castle_snezhok/dice_roll1_05.ogg',
  ],
  rerolling: [
    '/assets/audio/castle_snezhok/dice_rerolling_01.ogg',
    '/assets/audio/castle_snezhok/dice_rerolling_02.ogg',
    '/assets/audio/castle_snezhok/dice_rerolling_03.ogg',
    '/assets/audio/castle_snezhok/dice_rerolling_04.ogg',
  ],
  poker_win: [
    '/assets/audio/castle_snezhok/dice_poker_win_01.ogg',
    '/assets/audio/castle_snezhok/dice_poker_win_02.ogg',
    '/assets/audio/castle_snezhok/dice_poker_win_03.ogg',
  ],
  win: [
    '/assets/audio/castle_snezhok/dice_win_01.ogg',
    '/assets/audio/castle_snezhok/dice_win_02.ogg',
    '/assets/audio/castle_snezhok/dice_win_03.ogg',
    '/assets/audio/castle_snezhok/dice_win_04.ogg',
  ],
  lose: [
    '/assets/audio/castle_snezhok/dice_lose_01.ogg',
    '/assets/audio/castle_snezhok/dice_lose_02.ogg',
    '/assets/audio/castle_snezhok/dice_lose_03.ogg',
    '/assets/audio/castle_snezhok/dice_lose_04.ogg',
    '/assets/audio/castle_snezhok/dice_lose_05.ogg',
  ],
  draw: [
    '/assets/audio/castle_snezhok/dice_draw_01.ogg',
    '/assets/audio/castle_snezhok/dice_draw_02.ogg',
    '/assets/audio/castle_snezhok/dice_draw_03.ogg',
  ],
  tease: [
    '/assets/audio/castle_snezhok/dice_tease_01.ogg',
    '/assets/audio/castle_snezhok/dice_tease_02.ogg',
    '/assets/audio/castle_snezhok/dice_tease_03.ogg',
    '/assets/audio/castle_snezhok/dice_tease_04.ogg',
  ],
};

export const UGOLYOK_DICE_QUIPS: Readonly<Record<DicePokerSnezhokMood, readonly string[]>> = {
  idle: [
    'Пять костей, дубовый лоток и жар от камина. Делай ставку, хозяин — посмотрим, чья рука сегодня вернее.',
    'В костях не спрячешься за блефом, тут всё решает звон граней. Готов сыграть со мной, а не со Снежком?',
    'Кости уже тёплые. Бросай — и посмотрим, покорятся ли тебе шестёрки.',
    'Обыграешь мою комбинацию — заберёшь ×1.85. Выкинешь Каре или Покер — заплачу до ×2.4 без единого вздоха.',
  ],
  roll1: [
    'Любопытный расклад. Ну же, хозяин, выбирай хладнокровно: что бережёшь, а что отправишь в огонь переброса?',
    'Посмотри на мои кости. Спокойно. У тебя ещё есть второй бросок — не промахнись.',
    'Неплохо легло. Вопрос только в том, хватит ли тебе смелости рискнуть ради комбинации повыше.',
    'Выбирай кости для переброса. Я никуда не тороплюсь — люблю смотреть, как игроки думают.',
    'Интересно… оставишь как есть или попробуешь вырвать у судьбы что-то погорячее?',
  ],
  rerolling: [
    'Звенит дерево, крутятся грани… вот он, лучший миг партии.',
    'Полетели. Шестёрки знают, чья ладонь теплее.',
    'Слушай этот стук. Сейчас всё решится без лишних слов.',
    'Красивый бросок. Посмотрим, на какую грань упадёт удача.',
  ],
  poker_win: [
    '…Покер или Каре? Ну надо же. Признаю, хозяин, такой бросок заставил бы замолчать даже весь «Золотой Кубок».',
    'Впечатляет. Честно — я даже проверять кости не буду, слишком красиво легло. Забирай свой огромный куш.',
    'Хм… все грани легли как по приказу. Сегодня огонь явно на твоей стороне. Держи золото.',
  ],
  win: [
    'Твоя комбинация старше. Спорить с костями бессмысленно — забирай выигрыш, хозяин.',
    'Вытянул-таки победу на втором броске. Хороший расчёт… но реванш я запомню.',
    'Чистая победа. Мне нравится, когда соперник умеет держать удар. Сыграем ещё?',
    'Неплохо, очень неплохо. Забирай монеты — посмотрим, удержишь ли удачу в следующем раунде.',
  ],
  lose: [
    'Мои кости старше. Тихо, чисто и без суеты — золотишко переходит ко мне.',
    'Увы, хозяин, не те грани. Надо было довериться чутью и перебросить ещё одну.',
    'Кости любят спокойную руку. Снежок бы уже прыгала от радости, а я просто аккуратно сложу выигрыш.',
    'На этот раз жар оказался на моей стороне. Хочешь отыграться — стаканчик ждёт.',
    'Слишком осторожный бросок… или слишком дерзкий. В любом случае, партия моя.',
  ],
  draw: [
    'Ровно вровень, до последней точки. Редкое совпадение — возвращаю ставку, переиграем.',
    'Ничья. Даже кости решили, что мы с тобой стоим друг друга. Бросай ещё раз.',
    'Идеальное равновесие. Забирай монеты обратно и докажи, что следующий бросок будет твоим.',
  ],
  tease: [
    'Не гадай по моему лицу — я всё равно не выдам, довольна ли своим броском.',
    'Снежок вечно дует на кубики и шепчет им сказки. А я просто грею их в ладони — работает не хуже.',
    'Если выбросишь пять единиц, я даже не засмеюсь. Просто очень многозначительно посмотрю.',
    'Тряси стакан увереннее, хозяин. Кости сразу чувствуют, когда игрок боится проиграть.',
  ],
};

export const UGOLYOK_DICE_QUIP_AUDIO_URLS: Readonly<
  Record<DicePokerSnezhokMood, readonly (string | null)[]>
> = {
  idle: [null, null, null, null],
  roll1: [null, null, null, null, null],
  rerolling: [null, null, null, null],
  poker_win: [null, null, null],
  win: [null, null, null, null],
  lose: [null, null, null, null, null],
  draw: [null, null, null],
  tease: [null, null, null, null],
};

export function getSnezhokDiceQuipAudioUrl(
  mood: DicePokerSnezhokMood,
  text: string | null | undefined
): string | null {
  if (!text) return null;
  const idx = SNEZHOK_DICE_QUIPS[mood]?.indexOf(text) ?? -1;
  if (idx < 0) return null;
  return SNEZHOK_DICE_QUIP_AUDIO_URLS[mood]?.[idx] ?? null;
}

export function getCastleDiceQuipAudioUrl(
  host: 'snezhok' | 'ugolyok',
  mood: DicePokerSnezhokMood,
  text: string | null | undefined
): string | null {
  if (!text) return null;
  if (host === 'ugolyok') {
    const idx = UGOLYOK_DICE_QUIPS[mood]?.indexOf(text) ?? -1;
    if (idx < 0) return null;
    return UGOLYOK_DICE_QUIP_AUDIO_URLS[mood]?.[idx] ?? null;
  }
  return getSnezhokDiceQuipAudioUrl(mood, text);
}

export interface DiceQuipHistory {
  recent: string[];
}

export function createDiceQuipHistory(): DiceQuipHistory {
  return { recent: [] };
}

export function mapDiceOutcomeToMood(outcome: DicePokerOutcome): DicePokerSnezhokMood {
  switch (outcome) {
    case 'poker_win':
    case 'quads_win':
      return 'poker_win';
    case 'win':
      return 'win';
    case 'lose':
      return 'lose';
    case 'draw':
      return 'draw';
    default:
      return 'idle';
  }
}

export function pickCastleDiceQuip(
  host: 'snezhok' | 'ugolyok',
  mood: DicePokerSnezhokMood,
  currentText: string | null,
  history?: DiceQuipHistory
): string {
  const source = host === 'ugolyok' ? UGOLYOK_DICE_QUIPS : SNEZHOK_DICE_QUIPS;
  const pool = source[mood] ?? source.idle;
  const recentSet = new Set(history?.recent ?? []);
  let candidates = pool.filter((line) => line !== currentText && !recentSet.has(line));
  if (candidates.length === 0) {
    candidates = pool.filter((line) => line !== currentText);
  }
  if (candidates.length === 0) {
    candidates = [...pool];
  }
  const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
  if (history) {
    history.recent.push(picked);
    if (history.recent.length > 6) {
      history.recent.shift();
    }
  }
  return picked;
}

export function pickSnezhokDiceQuip(
  mood: DicePokerSnezhokMood,
  currentText: string | null,
  history?: DiceQuipHistory
): string {
  return pickCastleDiceQuip('snezhok', mood, currentText, history);
}
