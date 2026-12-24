import React, { useEffect, useRef } from 'react';

export interface NewsGifVideoProps {
  src: string;
  active?: boolean;
  preload?: 'none' | 'metadata' | 'auto';
  className?: string;
  ariaLabel?: string;
  onError?: () => void;
}

/**
 * Renders a silent, endlessly looping MP4 clip behaving identically to an animated GIF.
 * Enforces muted property directly on the DOM node so autoplay succeeds across Safari/Chrome/iOS.
 */
export const NewsGifVideo: React.FC<NewsGifVideoProps> = ({
  src,
  active = true,
  preload = 'auto',
  className = '',
  ariaLabel,
  onError,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.defaultMuted = true;
    el.muted = true;
    if (active) {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Ignore browser autoplay policy rejections until user interaction
        });
      }
    } else {
      el.pause();
    }
  }, [active, src]);

  return (
    <video
      ref={videoRef}
      src={src}
      autoPlay={active}
      loop
      muted
      playsInline
      disablePictureInPicture
      preload={preload}
      draggable={false}
      aria-label={ariaLabel}
      onError={onError}
      className={className}
    />
  );
};
