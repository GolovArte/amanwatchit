import { Award, CheckCircle2, Coins } from 'lucide-react';
import type {
  WatchedReviewRewardAwardDTO,
  WatchedReviewRewardProgressDTO,
} from '../types';

export function formatWatchedRewardToast(
  baseMessage: string,
  reward: WatchedReviewRewardAwardDTO | null | undefined
): string {
  if (!reward || reward.coins_awarded <= 0) {
    return baseMessage;
  }

  if (reward.milestone_bonus_coins > 0 && reward.milestone_reached !== null) {
    const parts: string[] = [];
    if (reward.review_coins > 0) {
      parts.push(`+${reward.review_coins} Е за отзыв`);
    }
    parts.push(
      `бонус +${reward.milestone_bonus_coins} Е за ${reward.milestone_reached} отзывов в «Просмотрено»`
    );
    return `${baseMessage} Начислено ${parts.join(' и ')} (всего +${reward.coins_awarded} Е)!`;
  }

  if (reward.watch_status && reward.watch_status !== 'watched') {
    return `${baseMessage} Начислено +${reward.coins_awarded} Е за добавление тайтла!`;
  }

  return `${baseMessage} Начислено +${reward.coins_awarded} Е за отзыв!`;
}

export function isRewardProgramActive(
  progress: WatchedReviewRewardProgressDTO | undefined | null
): boolean {
  if (!progress) return false;
  const s = progress.settings;
  return (
    s.enabled &&
    (s.coins_per_review > 0 || (s.milestone_every > 0 && s.milestone_bonus_coins > 0))
  );
}

interface WatchedReviewCharHintProps {
  text: string;
  progress: WatchedReviewRewardProgressDTO | undefined | null;
  titleId?: number | null;
  kind?: 'review' | 'note';
}

export function WatchedReviewCharHint({
  text,
  progress,
  titleId,
  kind = 'review',
}: WatchedReviewCharHintProps) {
  if (!isRewardProgramActive(progress) || !progress) {
    return null;
  }

  const { settings, rewarded_title_ids } = progress;
  const milestoneTitleIds = progress.milestone_title_ids ?? rewarded_title_ids;
  const hasTitleId = typeof titleId === 'number' && titleId > 0;
  const alreadyBaseRewarded = hasTitleId && rewarded_title_ids.includes(titleId);
  const alreadyMilestoneCounted = hasTitleId && milestoneTitleIds.includes(titleId);

  // In «Смотрю» / «Играю» and «Запланировано»: +1 coin on title add, no length requirement, no milestone
  if (kind === 'note') {
    if (alreadyBaseRewarded) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-[#9A968E]">
          <CheckCircle2 className="w-3 h-3 text-[#22C55E] shrink-0" />
          <span>Награда за добавление этого тайтла уже получена</span>
        </span>
      );
    }
    if (settings.coins_per_review <= 0) {
      return null;
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#22C55E]">
        <Coins className="w-3 h-3 shrink-0" />
        <span>
          За добавление тайтла начислится +{settings.coins_per_review} Е (заметка необязательна)
        </span>
      </span>
    );
  }

  // In «Просмотрено» / «Пройдено»: requires > min_review_length chars and counts toward milestone streak
  const hasMilestoneProgram = settings.milestone_every > 0 && settings.milestone_bonus_coins > 0;

  if (alreadyMilestoneCounted || (alreadyBaseRewarded && !hasMilestoneProgram)) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-[#9A968E]">
        <CheckCircle2 className="w-3 h-3 text-[#22C55E] shrink-0" />
        <span>Награда за отзыв на этот тайтл уже получена</span>
      </span>
    );
  }

  const trimmedLen = text.trim().length;
  const requiredLen = settings.min_review_length + 1;
  const qualifies = trimmedLen >= requiredLen;
  const remaining = Math.max(0, requiredLen - trimmedLen);

  const effectiveBaseCoins = alreadyBaseRewarded ? 0 : settings.coins_per_review;
  const willHitMilestone = hasMilestoneProgram && progress.reviews_until_milestone === 1;

  const rewardSummary = willHitMilestone
    ? effectiveBaseCoins > 0
      ? `+${effectiveBaseCoins + settings.milestone_bonus_coins} Е (включая бонус +${settings.milestone_bonus_coins} Е)`
      : `бонус +${settings.milestone_bonus_coins} Е за серию`
    : effectiveBaseCoins > 0
      ? `+${effectiveBaseCoins} Е`
      : `зачёт в серию на +${settings.milestone_bonus_coins} Е`;

  if (qualifies) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#22C55E]">
        <Coins className="w-3 h-3 shrink-0" />
        <span>Отзыв подходит для награды: {rewardSummary}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-[#D4A853]">
      <Coins className="w-3 h-3 shrink-0" />
      <span>
        {trimmedLen === 0
          ? `Напишите отзыв длиннее ${settings.min_review_length} симв. — ${rewardSummary}`
          : `Ещё ${remaining} симв. до награды (${rewardSummary})`}
      </span>
    </span>
  );
}

interface WatchedRewardProgressBannerProps {
  progress: WatchedReviewRewardProgressDTO | undefined | null;
}

export function WatchedRewardProgressBanner({
  progress,
}: WatchedRewardProgressBannerProps) {
  if (!isRewardProgramActive(progress) || !progress) {
    return null;
  }

  const { settings, rewarded_reviews_count, current_milestone_progress, reviews_until_milestone } =
    progress;
  const hasMilestone = settings.milestone_every > 0 && settings.milestone_bonus_coins > 0;
  const progressPct = hasMilestone
    ? Math.min(100, Math.round((current_milestone_progress / settings.milestone_every) * 100))
    : 0;

  return (
    <section
      aria-label="Награды на странице Просмотр"
      className="rounded-xl border border-[#D4A853]/25 bg-[#141419]/90 backdrop-blur-[2px] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg border border-[#D4A853]/35 bg-[#D4A853]/10 flex items-center justify-center text-[#D4A853] shrink-0">
          <Award className="w-4 h-4" />
        </div>
        <div className="min-w-0 text-xs">
          <p className="text-[#F5F3EE] font-medium leading-snug">
            Награды в «Просмотре»:{' '}
            {settings.coins_per_review > 0 && (
              <>
                <span className="font-mono text-[#D4A853]">
                  +{settings.coins_per_review} Е
                </span>{' '}
                за тайтл в любой вкладке (в «Просмотрено» нужен отзыв &gt;{' '}
                <span className="font-mono">{settings.min_review_length}</span> симв.)
              </>
            )}
            {hasMilestone && (
              <>
                {settings.coins_per_review > 0 ? ' · ' : ''}
                <span className="font-mono text-[#22C55E]">
                  +{settings.milestone_bonus_coins} Е
                </span>{' '}
                бонус за каждые <span className="font-mono">{settings.milestone_every}</span>{' '}
                отзывов в «Просмотрено»
              </>
            )}
          </p>
        </div>
      </div>

      {hasMilestone && (
        <div className="flex flex-wrap items-center gap-4 shrink-0 text-xs">
          <div className="text-[#9A968E]">
            Серия («Просмотрено»):{' '}
            <span className="font-mono font-semibold tabular-nums text-[#F5F3EE]">
              {rewarded_reviews_count}
            </span>
          </div>

          <div className="flex items-center gap-2.5 min-w-[190px]">
            <div className="flex-1 h-2 rounded-full bg-[#0B0B0E] border border-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#D4A853] to-[#22C55E] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="font-mono text-[11px] tabular-nums text-[#D4A853] whitespace-nowrap">
              {current_milestone_progress}/{settings.milestone_every} (ещё {reviews_until_milestone})
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

interface WatchedReviewShortNudgeProps {
  text: string | null;
  progress: WatchedReviewRewardProgressDTO | undefined | null;
  titleId: number | null;
  onEdit: () => void;
  kind?: 'review' | 'note';
}

export function WatchedReviewShortNudge({
  text,
  progress,
  titleId,
  onEdit,
  kind = 'review',
}: WatchedReviewShortNudgeProps) {
  if (kind !== 'review' || !isRewardProgramActive(progress) || !progress) {
    return null;
  }

  const { settings, rewarded_title_ids } = progress;
  const milestoneTitleIds = progress.milestone_title_ids ?? rewarded_title_ids;
  const hasTitleId = typeof titleId === 'number' && titleId > 0;
  const alreadyBaseRewarded = hasTitleId && rewarded_title_ids.includes(titleId);
  const alreadyMilestoneCounted = hasTitleId && milestoneTitleIds.includes(titleId);
  const hasMilestoneProgram = settings.milestone_every > 0 && settings.milestone_bonus_coins > 0;

  if (alreadyMilestoneCounted || (alreadyBaseRewarded && !hasMilestoneProgram)) {
    return null;
  }

  const trimmedLen = (text ?? '').trim().length;
  const requiredLen = settings.min_review_length + 1;
  if (trimmedLen >= requiredLen) {
    return null;
  }

  const remaining = requiredLen - trimmedLen;
  const effectiveBaseCoins = alreadyBaseRewarded ? 0 : settings.coins_per_review;
  const rewardLabel =
    effectiveBaseCoins > 0
      ? `+${effectiveBaseCoins} Е`
      : `зачёт в серию на +${settings.milestone_bonus_coins} Е`;

  return (
    <button
      type="button"
      onClick={onEdit}
      className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#D4A853] hover:text-[#E5BC6B] transition-colors cursor-pointer text-left"
    >
      <Coins className="w-3 h-3 shrink-0" />
      <span>
        {trimmedLen === 0
          ? `Добавьте отзыв длиннее ${settings.min_review_length} симв. и получите ${rewardLabel}`
          : `Дополните отзыв ещё на ${remaining} симв. (нужно > ${settings.min_review_length}), чтобы получить ${rewardLabel}`}
      </span>
    </button>
  );
}
