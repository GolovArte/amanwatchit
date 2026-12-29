import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SnezhokFullBodyPortrait } from '../features/idleRpg/SnezhokFullBodyPortrait';
import { useNyQuest } from '../features/nyQuest/NyQuestProvider';

export interface SnezhokConcertShowProps {
  /** Activates dancing Snezhok and concert spotlights while the auction wheel is spinning. */
  active: boolean;
  /**
   * Use 'absolute' inside fixed full-screen modals (AuctionWheelModal) and 'fixed' on
   * scrollable pages (AuctionDetailPage, AuctionListPage) so beams light up the whole viewport.
   */
  positioning?: 'fixed' | 'absolute';
  /** Keep the concert arena spotlights active while hiding the left-side dancing Snezhok portrait. */
  hideDancer?: boolean;
}

const STAGE_MOTES = [
  { left: '14%', bottom: '12%', size: 5, delay: '0ms', duration: '3.2s', color: '#FEF08A' },
  { left: '34%', bottom: '18%', size: 4, delay: '600ms', duration: '3.8s', color: '#93C5FD' },
  { left: '58%', bottom: '10%', size: 6, delay: '1200ms', duration: '3.4s', color: '#FDE047' },
  { left: '76%', bottom: '20%', size: 4, delay: '1800ms', duration: '4.0s', color: '#FDA4AF' },
  { left: '26%', bottom: '28%', size: 5, delay: '900ms', duration: '3.5s', color: '#FFFFFF' },
  { left: '68%', bottom: '26%', size: 5, delay: '2200ms', duration: '3.7s', color: '#FDE68A' },
] as const;

const TRUSS_FIXTURES = [
  { left: '12%', glow: 'rgba(253, 224, 71, 0.95)', delay: '0ms' },
  { left: '31%', glow: 'rgba(251, 113, 133, 0.92)', delay: '320ms' },
  { left: '52%', glow: 'rgba(254, 249, 195, 0.96)', delay: '640ms' },
  { left: '72%', glow: 'rgba(96, 165, 250, 0.94)', delay: '180ms' },
  { left: '89%', glow: 'rgba(245, 158, 11, 0.95)', delay: '500ms' },
] as const;

/**
 * Concert stage overlay active while the auction wheel spins:
 * sweeping DMX-style arena spotlights illuminate the whole page and wheel,
 * two dedicated follow-spots lock onto Snezhok, and Snezhok dances on a lit stage pool.
 */
export const SnezhokConcertShow: React.FC<SnezhokConcertShowProps> = ({
  active,
  positioning = 'fixed',
  hideDancer = false,
}) => {
  const { snezhokMissing } = useNyQuest();
  const effectiveHideDancer = hideDancer || snezhokMissing;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const rootPosClass = positioning === 'fixed' ? 'fixed inset-0 z-40' : 'absolute inset-0 z-30';

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="snezhok-concert-show"
          aria-hidden="true"
          data-concert-show="active"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.15 : 0.45, ease: [0.16, 1, 0.3, 1] }}
          className={`${rootPosClass} pointer-events-none overflow-hidden select-none`}
        >
          {/* Ambient rhythmic concert haze washing the edges of the page */}
          <div
            className="concert-beat-wash absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 68% 42% at 50% 0%, rgba(251,191,36,0.16), transparent 68%), radial-gradient(ellipse 52% 48% at 22% 100%, rgba(245,158,11,0.24), transparent 64%), radial-gradient(ellipse 50% 44% at 88% 100%, rgba(56,189,248,0.14), transparent 66%)',
            }}
          />

          {/* Top concert lighting truss lamp cores */}
          <div className="absolute inset-x-0 top-0 h-16">
            {TRUSS_FIXTURES.map((fixture) => (
              <div
                key={fixture.left}
                className="concert-lens-pulse absolute -top-2 -translate-x-1/2"
                style={{ left: fixture.left, animationDelay: fixture.delay }}
              >
                <div
                  className="w-12 h-7 rounded-full blur-md"
                  style={{
                    background: `radial-gradient(circle, #FFFFFF 0%, ${fixture.glow} 42%, transparent 75%)`,
                  }}
                />
                <div className="absolute top-1.5 left-1/2 -translate-x-1/2 w-3.5 h-2 rounded-full bg-white shadow-[0_0_16px_6px_rgba(255,255,255,0.85)]" />
              </div>
            ))}
          </div>

          {/* Layer 1: Wide sweeping concert arena spotlights across the entire page & wheel */}
          <div className="absolute inset-0 mix-blend-screen">
            {/* Beam A: Warm concert gold sweeping from upper-left across center & wheel */}
            <div
              className="concert-beam-a absolute -top-4 left-[12%] -ml-[17vw] w-[34vw] min-w-[260px] max-w-[520px] h-[135vh]"
              style={{
                clipPath: 'polygon(47% 0%, 53% 0%, 100% 100%, 0% 100%)',
                background:
                  'linear-gradient(180deg, rgba(255,252,225,0.52) 0%, rgba(251,191,36,0.26) 28%, rgba(245,158,11,0.10) 64%, transparent 100%)',
                filter: 'blur(6px)',
              }}
            />

            {/* Beam B: Cool concert sapphire sweeping from upper-right across the arena */}
            <div
              className="concert-beam-b absolute -top-4 left-[72%] -ml-[17vw] w-[34vw] min-w-[260px] max-w-[520px] h-[135vh]"
              style={{
                clipPath: 'polygon(47% 0%, 53% 0%, 100% 100%, 0% 100%)',
                background:
                  'linear-gradient(180deg, rgba(224,242,254,0.48) 0%, rgba(56,189,248,0.24) 30%, rgba(59,130,246,0.09) 65%, transparent 100%)',
                filter: 'blur(7px)',
              }}
            />

            {/* Beam C: Stage crimson-rose diagonal accent beam */}
            <div
              className="concert-beam-c absolute -top-4 left-[31%] -ml-[13vw] w-[26vw] min-w-[210px] max-w-[400px] h-[132vh]"
              style={{
                clipPath: 'polygon(46% 0%, 54% 0%, 100% 100%, 0% 100%)',
                background:
                  'linear-gradient(180deg, rgba(255,228,230,0.42) 0%, rgba(251,113,133,0.22) 32%, rgba(244,63,94,0.08) 66%, transparent 100%)',
                filter: 'blur(8px)',
              }}
            />

            {/* Beam D: Crisp warm-white spotlight sweeping from far right */}
            <div
              className="concert-beam-d absolute -top-4 left-[89%] -ml-[14vw] w-[28vw] min-w-[220px] max-w-[430px] h-[135vh]"
              style={{
                clipPath: 'polygon(47% 0%, 53% 0%, 100% 100%, 0% 100%)',
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.46) 0%, rgba(253,224,71,0.20) 32%, rgba(217,119,6,0.08) 66%, transparent 100%)',
                filter: 'blur(7px)',
              }}
            />
          </div>

          {/* Layer 2: Dedicated intersecting follow-spot beams locked directly onto Snezhok left of the wheel */}
          {!hideDancer && (
          <div className="absolute bottom-0 left-0 lg:left-[max(0px,calc(50%-670px))] xl:left-[max(0px,calc(50%-745px))] 2xl:left-[max(0px,calc(50%-785px))] w-[340px] sm:w-[440px] lg:w-[480px] xl:w-[540px] 2xl:w-[580px] h-full mix-blend-screen">
            {/* Follow-spot 1: Bright champagne-gold beam streaming straight onto Snezhok */}
            <div
              className="concert-followspot-left absolute -top-6 left-[34%] -ml-[120px] sm:-ml-[160px] w-[240px] sm:w-[340px] h-[112%]"
              style={{
                clipPath: 'polygon(45% 0%, 55% 0%, 96% 100%, 4% 100%)',
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.60) 0%, rgba(254,240,138,0.36) 36%, rgba(245,158,11,0.22) 76%, rgba(251,191,36,0.06) 100%)',
                filter: 'blur(5px)',
              }}
            />
            {/* Follow-spot 2: Cross-angled crisp white-cyan concert spot onto Snezhok */}
            <div
              className="concert-followspot-right absolute -top-6 left-[64%] -ml-[115px] sm:-ml-[150px] w-[230px] sm:w-[320px] h-[112%]"
              style={{
                clipPath: 'polygon(46% 0%, 54% 0%, 95% 100%, 5% 100%)',
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.52) 0%, rgba(186,230,253,0.28) 38%, rgba(96,165,250,0.15) 76%, transparent 100%)',
                filter: 'blur(6px)',
              }}
            />
          </div>
          )}

          {/* Layer 3: Enlarged Dancing Snezhok positioned directly to the left of the centered wheel */}
          {!effectiveHideDancer && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 90, scale: 0.9 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 78, scale: 0.92 }}
            transition={{
              duration: prefersReducedMotion ? 0.15 : 0.55,
              delay: prefersReducedMotion ? 0 : 0.14,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="absolute bottom-0 left-1 sm:left-4 md:left-6 lg:left-[max(8px,calc(50%-580px))] xl:left-[max(12px,calc(50%-655px))] 2xl:left-[max(16px,calc(50%-690px))] flex flex-col items-center"
          >
            {/* Lit concert floor pool & golden stage ring beneath Snezhok's boots */}
            <div
              className="concert-floor-pulse absolute bottom-1 left-1/2 w-[145%] h-10 sm:h-12 rounded-full mix-blend-screen"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255,251,235,0.68) 0%, rgba(253,224,71,0.42) 34%, rgba(245,158,11,0.16) 62%, transparent 78%)',
                filter: 'blur(6px)',
              }}
            />
            <div
              className="concert-floor-pulse absolute bottom-2 left-1/2 w-[112%] h-5 sm:h-6 rounded-full border border-[#FDE047]/45 shadow-[0_0_24px_rgba(251,191,36,0.55)]"
              style={{ animationDelay: '180ms' }}
            />

            {/* Rising concert dust/light motes illuminated in the spotlights around Snezhok */}
            <div className="absolute inset-x-[-20%] bottom-4 top-[-24%] overflow-visible">
              {STAGE_MOTES.map((mote, index) => (
                <span
                  key={index}
                  className="concert-mote-rise absolute rounded-full"
                  style={{
                    left: mote.left,
                    bottom: mote.bottom,
                    width: `${mote.size}px`,
                    height: `${mote.size}px`,
                    backgroundColor: mote.color,
                    boxShadow: `0 0 10px 2px ${mote.color}`,
                    animationDelay: mote.delay,
                    animationDuration: mote.duration,
                  }}
                />
              ))}
            </div>

            {/* Full-body enlarged Snezhok performing her smooth 50-second looped concert dance */}
            <div className="relative w-40 sm:w-52 md:w-60 lg:w-[280px] xl:w-[350px] 2xl:w-[380px] drop-shadow-[0_0_28px_rgba(253,224,71,0.46)]">
              <SnezhokFullBodyPortrait
                dancing
                danceRoutine="concert50s"
                state="dealing"
                className="w-full"
              />
            </div>
          </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
