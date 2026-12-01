'use client';

import { useEffect, useRef } from 'react';
import type { ImgHTMLAttributes, SyntheticEvent } from 'react';

/**
 * <img> that fades in once it has decoded, instead of popping in.
 *
 * It deliberately uses a DOM attribute (data-loaded) rather than React state: a state flag would cost one
 * extra render per image, which adds up on the Kasir grid. Images that are already cached are marked in the
 * mount effect. The size of the box is always owned by the parent (aspect-ratio / fixed size in CSS), so
 * nothing shifts while the image loads. Styling lives next to the `img[data-fade]` rule in app/motion.css.
 */
export function FadeImage({ onLoad, alt = '', ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) el.dataset.loaded = 'true';
  }, []);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      ref={ref}
      alt={alt}
      data-fade=""
      onLoad={(e: SyntheticEvent<HTMLImageElement>) => {
        e.currentTarget.dataset.loaded = 'true';
        onLoad?.(e);
      }}
    />
  );
}
