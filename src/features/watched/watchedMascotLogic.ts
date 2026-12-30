import type {
  TitleCategory,
  TitleSeasonDTO,
  WatchedMediaDomain,
  WatchedReviewRewardProgressDTO,
  WatchStatus,
} from '../../types';

function pickRandomLine(pool: readonly string[], random01 = Math.random()): string {
  if (pool.length === 0) return '';
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(random01) ? random01 : 0));
  return pool[Math.floor(clamped * pool.length)] ?? pool[0];
}

export type WatchedMascotDomain = WatchedMediaDomain | 'also';
export type WatchedMascotRatingTier = 'high' | 'mid' | 'low';
export type WatchedMascotCharacter = 'snezhok' | 'ugolyok';

export type WatchedMascotEvent =
  | { seq: number; type: 'domain_changed'; domain: WatchedMascotDomain }
  | {
      seq: number;
      type: 'status_changed';
      status: WatchStatus;
      domain: WatchedMascotDomain;
      planCount: number;
    }
  | {
      seq: number;
      type: 'rating_selected';
      rating: number;
      domain: WatchedMascotDomain;
      titleName?: string;
    }
  | {
      seq: number;
      type: 'entry_completed';
      titleName: string;
      domain: WatchedMascotDomain;
      rating?: number | null;
      rewardCoins?: number;
    }
  | {
      seq: number;
      type: 'progress_finale';
      titleName: string;
      domain: WatchedMascotDomain;
      label: string;
    }
  | {
      seq: number;
      type: 'review_saved';
      titleName: string;
      domain: WatchedMascotDomain;
      rating?: number | null;
      rewardCoins?: number;
    }
  | {
      seq: number;
      type: 'review_threshold_reached';
      domain: WatchedMascotDomain;
      rewardSummary?: string;
    }
  | {
      seq: number;
      type: 'collection_expanded';
      collectionName: string;
      count: number;
      domain: WatchedMascotDomain;
    };

/** Threshold for Ugolyok's backlog roast in "Запланировано" ("plan_to_watch"). */
export const WATCHED_BACKLOG_ROAST_THRESHOLD = 30;

/**
 * Backend stores ratings in half-star steps 1..10 (1 = 0.5★, 9 = 4.5★, 10 = 5★).
 * - 9..10 => 'high' (Snezhok jumps for joy, Ugolyok respectfully notes it down)
 * - 1..3  => 'low'  (Snezhok shocked, Ugolyok smirks and encourages a spicy review)
 * - 4..8  => 'mid'
 */
export function classifyWatchedRating(
  rating: number | null | undefined
): WatchedMascotRatingTier | null {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating <= 0) {
    return null;
  }
  if (rating >= 9) return 'high';
  if (rating <= 3) return 'low';
  return 'mid';
}

/** True when the user's "Запланировано" backlog exceeds 30 titles. */
export function isBacklogOverloaded(planCount: number): boolean {
  return Number.isFinite(planCount) && planCount > WATCHED_BACKLOG_ROAST_THRESHOLD;
}

/**
 * Detects whether the user just marked the final episode of the final season
 * in `EpisodeProgressGrid`.
 */
export function isLastEpisodeMarked(
  seasons: readonly TitleSeasonDTO[] | null | undefined,
  watchedSeason: number | null | undefined,
  watchedEpisode: number | null | undefined
): boolean {
  if (
    !seasons ||
    seasons.length === 0 ||
    typeof watchedSeason !== 'number' ||
    typeof watchedEpisode !== 'number'
  ) {
    return false;
  }
  const validSeasons = seasons.filter(
    (s) => Number.isFinite(s.season_number) && Number.isFinite(s.episode_count) && s.episode_count > 0
  );
  if (validSeasons.length === 0) return false;
  const lastSeason = validSeasons.reduce((best, curr) =>
    curr.season_number > best.season_number ? curr : best
  );
  return watchedSeason === lastSeason.season_number && watchedEpisode >= lastSeason.episode_count;
}

/**
 * Detects whether the user just marked the final chapter (manga/manhwa/manhua)
 * or final issue (comic) in `ReadingProgressControl`.
 */
export function isLastReadingUnitMarked(
  category: TitleCategory,
  watchedEpisode: number | null | undefined,
  lastChapter?: string | null,
  totalIssues?: number | null
): boolean {
  if (typeof watchedEpisode !== 'number' || !Number.isFinite(watchedEpisode) || watchedEpisode <= 0) {
    return false;
  }
  if (category === 'comic') {
    return typeof totalIssues === 'number' && Number.isFinite(totalIssues) && totalIssues > 0
      ? watchedEpisode >= totalIssues
      : false;
  }
  if (category === 'manga') {
    if (!lastChapter) return false;
    const match = String(lastChapter).trim().match(/^\d+(?:\.\d+)?/);
    if (!match) return false;
    const parsed = Number(match[0]);
    if (!Number.isFinite(parsed) || parsed < 1) return false;
    return watchedEpisode >= Math.floor(parsed);
  }
  return false;
}

export interface ReviewRewardProgressSnapshot {
  active: boolean;
  alreadyRewarded: boolean;
  qualifies: boolean;
  trimmedLen: number;
  requiredLen: number;
  remaining: number;
  pct: number;
}

/**
 * Computes live progress toward the review-length coin reward threshold
 * (`settings.min_review_length + 1`, matching `WatchedReviewCharHint`).
 */
export function computeReviewRewardProgress(
  text: string,
  progress: WatchedReviewRewardProgressDTO | null | undefined,
  titleId: number | null | undefined
): ReviewRewardProgressSnapshot {
  const trimmedLen = text.trim().length;
  const s = progress?.settings;
  const hasMilestoneProgram = Boolean(s && s.milestone_every > 0 && s.milestone_bonus_coins > 0);
  const programActive = Boolean(
    progress && s && s.enabled && (s.coins_per_review > 0 || hasMilestoneProgram)
  );
  if (!programActive || !progress || !s) {
    return {
      active: false,
      alreadyRewarded: false,
      qualifies: false,
      trimmedLen,
      requiredLen: 0,
      remaining: 0,
      pct: 0,
    };
  }
  const hasTitleId = typeof titleId === 'number' && titleId > 0;
  const milestoneTitleIds = progress.milestone_title_ids ?? progress.rewarded_title_ids;
  const alreadyBaseRewarded = hasTitleId && progress.rewarded_title_ids.includes(titleId);
  const alreadyMilestoneCounted = hasTitleId && milestoneTitleIds.includes(titleId);
  const alreadyRewarded = alreadyMilestoneCounted || (alreadyBaseRewarded && !hasMilestoneProgram);
  const requiredLen = Math.max(1, s.min_review_length + 1);
  const remaining = Math.max(0, requiredLen - trimmedLen);
  const qualifies = !alreadyRewarded && trimmedLen >= requiredLen;
  const pct = alreadyRewarded
    ? 100
    : Math.min(100, Math.round((trimmedLen / requiredLen) * 100));

  return {
    active: true,
    alreadyRewarded,
    qualifies,
    trimmedLen,
    requiredLen,
    remaining,
    pct,
  };
}

export function getWatchedCompletionBadgeText(domain: WatchedMascotDomain): string {
  if (domain === 'game') return 'Пройдено!';
  if (domain === 'reading') return 'Прочитано!';
  return 'Просмотрено!';
}

function truncateTitle(title: string | undefined, maxLen = 24): string {
  if (!title) return '';
  const trimmed = title.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

function formatStarDisplay(halfSteps: number): string {
  const stars = halfSteps / 2;
  return Number.isInteger(stars) ? `${stars}★` : `${stars.toFixed(1)}★`;
}

const DOMAIN_LINES: Record<
  WatchedMascotDomain,
  { snezhok: readonly string[]; ugolyok: readonly string[] }
> = {
  video: {
    snezhok: [
      'Попкорн готов! Что смотрим сегодня?',
      'Пледик расстелен, свет приглушён — кинозал открыт!',
      'Ой, давай отметим свежий фильм с отзывом!',
    ],
    ugolyok: [
      'Кинокритик на посту. Посмотрим, чем удивит полка.',
      'Надеюсь, тут не только проходные блокбастеры.',
      'Хм… интересно, сколько здесь настоящей классики.',
    ],
  },
  game: {
    snezhok: [
      'Геймпад заряжен! Какую игру закрываем следующей?',
      'Ачивки сами себя не выбьют! Вперёд!',
      'Обожаю смотреть, какие игры вы прошли!',
    ],
    ugolyok: [
      'Надеюсь, проходили без лёгкого режима сложности.',
      'Посмотрим, кто тут реально доходит до титров.',
      'Игровой архив… придирчиво проверяю каждую платину.',
    ],
  },
  reading: {
    snezhok: [
      'Шур-шур страницами! Обожаю полку манги и комиксов!',
      'Ещё одну главу — и точно спать… наверное!',
      'Сколько томов! Давай отметим, на какой главе остановились!',
    ],
    ugolyok: [
      'Среди стопок томов оцениваю рисовку и темп сюжета.',
      'Комиксы и манга — редкий случай, когда я одобряю затяжные арки.',
      'Лишь бы онгоинг не оборвался на самом интересном.',
    ],
  },
  also: {
    snezhok: [
      'Ого, клубные находки! Тут всегда прячутся бриллианты!',
      'Стримы, ролики, блогеры — всё в одном месте!',
    ],
    ugolyok: [
      'Посмотрим, что клуб советует на вечер.',
      'Любопытные рекомендации… проверим вкус участников.',
    ],
  },
};

export function pickWatchedDomainLines(
  domain: WatchedMascotDomain,
  random01 = Math.random()
): { snezhok: string; ugolyok: string } {
  const pool = DOMAIN_LINES[domain];
  return {
    snezhok: pickRandomLine(pool.snezhok, random01),
    ugolyok: pickRandomLine(pool.ugolyok, (random01 * 1.37) % 1),
  };
}

export function pickWatchedBacklogRoast(
  planCount: number,
  domain: WatchedMascotDomain,
  random01 = Math.random()
): string {
  const noun =
    domain === 'game' ? 'игр' : domain === 'reading' ? 'тайтлов на чтение' : 'тайтлов';
  const pool = [
    `В планах уже ${planCount} ${noun}… Тут и трёх жизней не хватит!`,
    `${planCount} в «Запланировано»?! Это уже не список, а музей надежд.`,
    `Снежок, гляди: ${planCount} в планах. Дай бог закрыть хотя бы десяток до пенсии.`,
    `Ого, ${planCount} в бэклоге! Может, сначала досмотришь, а не будешь копить?`,
  ];
  return pickRandomLine(pool, random01);
}

export function pickWatchedStatusChangeLines(
  status: WatchStatus,
  domain: WatchedMascotDomain,
  planCount: number,
  random01 = Math.random()
): { snezhok: string; ugolyok: string; isBacklogRoast: boolean } {
  if (status === 'plan_to_watch' && isBacklogOverloaded(planCount)) {
    return {
      snezhok: pickRandomLine(
        [
          `Ой-ой, ${planCount} в планах! Но мы точно всё осилим!`,
          'Зато всегда есть из чего выбрать на вечер!',
        ],
        random01
      ),
      ugolyok: pickWatchedBacklogRoast(planCount, domain, random01),
      isBacklogRoast: true,
    };
  }

  if (status === 'watching') {
    const sLines =
      domain === 'game'
        ? ['В процессе прохождения! Не забудь сохраниться!', 'Так держать! Жду табличку «Пройдено!»']
        : domain === 'reading'
          ? ['Читаем потихоньку! Удобно отмечать главы прямо здесь!', 'Что там в следующей главе? Спойлеров не давай!']
          : ['Смотрим! Отмечай серии, чтобы не сбиться!', 'Надеюсь, без клиффхэнгера перед сном!'];
    const uLines =
      domain === 'game'
        ? ['Главное — не бросить на середине кампании.', 'Оценим, хватит ли терпения до финала.']
        : domain === 'reading'
          ? ['Не застрянь в вечном онгоинге.', 'Проверяю, честно ли двигается закладка.']
          : ['Посмотрим, дотянет ли до финальных титров.', 'Только не дропни после третьей серии.'];
    return {
      snezhok: pickRandomLine(sLines, random01),
      ugolyok: pickRandomLine(uLines, random01),
      isBacklogRoast: false,
    };
  }

  if (status === 'plan_to_watch') {
    return {
      snezhok: pickRandomLine(
        ['О, копилка планов! Выбирай, за что возьмёшься следующим!', 'Сколько вкусного на потом отложено!'],
        random01
      ),
      ugolyok: pickRandomLine(
        ['Список «когда-нибудь обязательно». Классика.', 'Главное — не дать этой полке превратиться в архив.'],
        random01
      ),
      isBacklogRoast: false,
    };
  }

  // status === 'watched'
  return {
    snezhok: pickRandomLine(
      ['Ух ты, какая солидная полка завершённого!', 'Обожаю перечитывать ваши отзывы и оценки!'],
      random01
    ),
    ugolyok: pickRandomLine(
      ['Архив вердиктов. Посмотрим, кто тут самый строгий критик.', 'Все звёзды на месте — придирчиво изучаю.'],
      random01
    ),
    isBacklogRoast: false,
  };
}

export function pickWatchedRatingReaction(
  rating: number,
  domain: WatchedMascotDomain,
  titleName?: string,
  random01 = Math.random()
): { tier: WatchedMascotRatingTier; snezhok: string; ugolyok: string } {
  const tier = classifyWatchedRating(rating) ?? 'mid';
  const stars = formatStarDisplay(rating);
  const shortTitle = truncateTitle(titleName);
  const named = shortTitle ? ` «${shortTitle}»` : '';

  if (tier === 'high') {
    const sLines =
      domain === 'game'
        ? [
            `Ураа, ${stars}!${named} — настоящий шедевр!`,
            `${stars}! Срочно записываю в золотую полку игр!`,
          ]
        : domain === 'reading'
          ? [
              `${stars}!${named} — взахлёб до последней страницы!`,
              `Ого, ${stars}! Точно надо поставить на верхнюю полку!`,
            ]
          : [
              `Ураа, ${stars}!${named} — в самое сердечко!`,
              `${stars}! Попкорн окупился на все сто!`,
            ];
    const uLines = [
      `${stars}… Уважаю. Записываю${named} в личный блокнот.`,
      `Редкая высокая оценка (${stars}). Придётся самой оценить.`,
      `Хм, ${stars} — достойно внимания критика.`,
    ];
    return {
      tier,
      snezhok: pickRandomLine(sLines, random01),
      ugolyok: pickRandomLine(uLines, random01),
    };
  }

  if (tier === 'low') {
    const sLines = [
      `Ой-ой, ${stars}?! Неужели всё было настолько плохо?!`,
      `${stars}… Мои ушки в шоке! Что там случилось?!`,
      `Ай, ${stars}! Хорошо, что предупредил остальных!`,
    ];
    const uLines = [
      `Хе-хе, ${stars}! Обожаю разгромные оценки — пиши отзыв жёстче!`,
      `${stars} — вот это я понимаю, честный разбор без жалости!`,
      `Наконец-то жёсткий вердикт (${stars}). Разнеси по фактам!`,
    ];
    return {
      tier,
      snezhok: pickRandomLine(sLines, random01),
      ugolyok: pickRandomLine(uLines, random01),
    };
  }

  return {
    tier,
    snezhok: pickRandomLine(
      [
        `${stars} — крепкий результат! Расскажешь в отзыве почему?`,
        `Оценка ${stars} принята! Любопытно почитать впечатления!`,
      ],
      random01
    ),
    ugolyok: pickRandomLine(
      [
        `${stars} — сдержанно и рассудительно. Одобряю.`,
        `Твёрдые ${stars}. Посмотрим, что напишешь в разборе.`,
      ],
      random01
    ),
  };
}

export function pickWatchedCompletionLines(
  titleName: string,
  domain: WatchedMascotDomain,
  rating?: number | null,
  rewardCoins?: number,
  random01 = Math.random()
): { snezhok: string; ugolyok: string; badgeText: string } {
  const badgeText = getWatchedCompletionBadgeText(domain);
  const shortTitle = truncateTitle(titleName, 22);
  const rewardTail = rewardCoins && rewardCoins > 0 ? ` И +${rewardCoins} монет в карман!` : '';
  const tier = classifyWatchedRating(rating);

  if (tier === 'low') {
    return {
      badgeText,
      snezhok: `«${shortTitle}» закрыто! Смелая оценка!${rewardTail}`,
      ugolyok: `Финал для «${shortTitle}» — и какой разгромный вердикт. Браво.`,
    };
  }

  const sLines = [
    `${badgeText} «${shortTitle}» теперь в архиве!${rewardTail}`,
    `Ура! «${shortTitle}» закрыто!${rewardTail}`,
  ];
  const uLines =
    tier === 'high'
      ? [`«${shortTitle}» в коллекции с высокой оценкой. Зачёт.`, `Достойное пополнение полки — «${shortTitle}».`]
      : [`Минус один пункт: «${shortTitle}» закрыто.`, `Отметили «${shortTitle}». Двигаемся к следующему.`];

  return {
    badgeText,
    snezhok: pickRandomLine(sLines, random01),
    ugolyok: pickRandomLine(uLines, random01),
  };
}

export function pickWatchedClickLine(
  who: WatchedMascotCharacter,
  domain: WatchedMascotDomain,
  activeStatus: WatchStatus,
  planCount: number,
  random01 = Math.random()
): string {
  if (who === 'ugolyok' && activeStatus === 'plan_to_watch' && isBacklogOverloaded(planCount)) {
    return pickWatchedBacklogRoast(planCount, domain, random01);
  }
  if (who === 'snezhok') {
    const byDomain =
      domain === 'game'
        ? [
            'Хи-хи, не отвлекай — я болею за твоё прохождение!',
            'Нажми на звёздочки — я сразу подпрыгну от радости!',
          ]
        : domain === 'reading'
          ? [
              'Осторожно, не помни закладку!',
              'Длинный отзыв приносит монетки — я подскажу, когда хватит!',
            ]
          : domain === 'also'
            ? [
                'Если нашёл крутой ролик — скорее делись с клубом!',
                'Хи-хи! Пойдём глянем, что там посоветовали!',
              ]
            : [
                'Осторожно, рассыплешь попкорн! Хи-хи!',
                'Ставь 5★ любимым фильмам — я обожаю их отмечать!',
              ];
    return pickRandomLine(byDomain, random01);
  }

  const ugByDomain =
    domain === 'game'
      ? [
          'Трогаешь критика? Сначала пройди хотя бы одну игру из планов.',
          'Ставь 1★ халтуре — я с удовольствием почитаю разбор.',
        ]
      : domain === 'reading'
        ? [
            'Не тряси стопку томов, я тут баланс держу.',
            'Хороший отзыв ценнее ста сухих звёздочек.',
          ]
        : domain === 'also'
          ? [
              'Одобряю только годные находки без кликбейта.',
              'Критику тоже нужен перерыв на пару роликов.',
            ]
          : [
              'Соблюдай тишину в кинозале! Я веду заметки.',
              'Люблю, когда в отзывах есть характер, а не просто «норм».',
            ];
  return pickRandomLine(ugByDomain, random01);
}

export type ReviewMotivatorState =
  | 'idle'
  | 'typing'
  | 'almost'
  | 'celebrate'
  | 'already_rewarded'
  | 'high_rating'
  | 'low_rating';

export function pickWatchedReviewMotivatorLine(
  who: WatchedMascotCharacter,
  state: ReviewMotivatorState,
  remaining: number,
  domain: WatchedMascotDomain,
  random01 = Math.random()
): string {
  if (state === 'celebrate') {
    return who === 'ugolyok'
      ? 'Отличный объём! Награда за разбор уже твоя.'
      : 'Ураа! Порог пробит — монетки за отзыв твои!';
  }
  if (state === 'low_rating') {
    return who === 'ugolyok'
      ? 'Обожаю разгромные оценки — пиши отзыв жёстче!'
      : 'Ой-ой, суровая оценка! Расскажи, что так разочаровало?';
  }
  if (state === 'high_rating') {
    return who === 'ugolyok'
      ? 'Высокий балл требует веских аргументов. Я записываю.'
      : 'Вау, почти максимум! Поделись, чем так зацепило!';
  }
  if (state === 'almost') {
    return who === 'ugolyok'
      ? `Ещё ${remaining} симв. — дожми финальный штрих.`
      : `Почти-почти! Осталось всего ${remaining} симв. до награды!`;
  }
  if (state === 'typing') {
    return who === 'ugolyok'
      ? `Неплохо идёт. До бонуса ещё ${remaining} симв.`
      : `Здорово пишешь! Ещё ${remaining} симв. — и будут монетки!`;
  }
  if (state === 'already_rewarded') {
    return who === 'ugolyok'
      ? 'Награда за этот тайтл уже получена, но хороший текст всегда к месту.'
      : 'Монетки за этот тайтл уже в копилке, но отзыв всё равно круто дополнить!';
  }
  const idleNoun =
    domain === 'game' ? 'прохождение' : domain === 'reading' ? 'впечатления о главах' : 'просмотр';
  return who === 'ugolyok'
    ? `Разбери ${idleNoun} подробнее — критики любят аргументы.`
    : `Напиши пару строк про ${idleNoun} — я помогу добежать до бонуса!`;
}

export function pickWatchedCollectionGuardLine(
  who: WatchedMascotCharacter,
  collectionName: string,
  count: number,
  domain: WatchedMascotDomain,
  random01 = Math.random()
): string {
  const shortName = truncateTitle(collectionName, 22);
  const unit = domain === 'game' ? 'игр' : domain === 'reading' ? 'томов' : 'тайтлов';
  if (who === 'snezhok') {
    return pickRandomLine(
      [
        `Охраняю полку «${shortName}»! Здесь уже ${count} ${unit}!`,
        `Какая уютная серия «${shortName}»! Ни пылинки не пропущу!`,
        `Я на страже коллекции «${shortName}» — всё разложено по порядку!`,
      ],
      random01
    );
  }
  return pickRandomLine(
    [
      `Полка «${shortName}» (${count}) под присмотром критика.`,
      `Серия «${shortName}»… интересно, все ли части держат планку.`,
      `Охраняю «${shortName}» от нечестных оценок.`,
    ],
    random01
  );
}

export function pickWatchedEmptyStateLines(
  kind: 'empty_list' | 'no_search_results',
  domain: WatchedMascotDomain,
  activeStatus: WatchStatus,
  random01 = Math.random()
): { snezhok: string; ugolyok: string } {
  if (kind === 'no_search_results') {
    return {
      snezhok: pickRandomLine(
        [
          'Всё обыскала с метёлкой — по такому запросу пусто!',
          'Хм, тут ничего не нашлось… попробуем другое слово?',
        ],
        random01
      ),
      ugolyok: pickRandomLine(
        [
          'Пустой поиск. Сними лишние фильтры.',
          'Здесь ничего нет — проверил каждый угол.',
        ],
        random01
      ),
    };
  }

  if (activeStatus === 'plan_to_watch') {
    return {
      snezhok: pickRandomLine(
        ['Полка планов чистенькая! Самое время добавить что-то интересное!', 'Ни одного тайтла в планах — пора пополнять!'],
        random01
      ),
      ugolyok: pickRandomLine(
        ['Редкое зрелище: пустой бэклог. Даже придраться не к чему.', 'Никаких долгов по планам. Пока что.'],
        random01
      ),
    };
  }

  const noun = domain === 'game' ? 'игр' : domain === 'reading' ? 'манги и комиксов' : 'фильмов';
  return {
    snezhok: pickRandomLine(
      [
        `Я уже подмела полку для ${noun} — можно ставить первый тайтл!`,
        'Тут пока тихо и пусто… давай добавим первую запись!',
      ],
      random01
    ),
    ugolyok: pickRandomLine(
      [
        'Полка пустует. Критику пока нечего разбирать.',
        'Ни одной записи — самое время открыть сезон.',
      ],
      random01
    ),
  };
}
