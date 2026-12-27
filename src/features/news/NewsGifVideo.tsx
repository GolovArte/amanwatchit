import React, { useEffect, useRef, useState } from 'react';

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
 * Uses IntersectionObserver (200px viewport margin) to lazily preload and play only clips
 * near the viewport while pausing offscreen cards to keep memory and CPU usage low.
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
  const [isInViewport, setIsInViewport] = useState<boolean>(
    () => typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsInViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsInViewport(entry.isIntersecting);
      },
      {
        rootMargin: '200px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [src]);

  const shouldPlay = active && isInViewport;
  const effectivePreload: 'none' | 'metadata' | 'auto' = isInViewport
    ? preload
    : preload === 'auto'
      ? 'metadata'
      : preload;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.defaultMuted = true;
    el.muted = true;
    if (shouldPlay) {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Ignore browser autoplay policy rejections until user interaction
        });
      }
    } else {
      el.pause();
    }
  }, [shouldPlay, src]);

  return (
    <video
      ref={videoRef}
      src={src}
      autoPlay={shouldPlay}
      loop
      muted
      playsInline
      disablePictureInPicture
      preload={effectivePreload}
      draggable={false}
      aria-label={ariaLabel}
      onError={onError}
      className={className}
    />
  );
};
