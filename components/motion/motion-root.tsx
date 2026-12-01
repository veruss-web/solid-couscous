'use client';

import type { ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';
import { DURATION, EASE } from '@/lib/motion';

/**
 * App-wide framer-motion configuration.
 *  - reducedMotion="user": people who enable "reduce motion" in their OS get opacity-only transitions
 *    (framer drops transforms and layout animations automatically).
 *  - default transition: any motion element that does not declare its own timing still uses the
 *    shared easing and a short micro duration instead of framer's spring default.
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: DURATION.micro, ease: EASE.out }}>
      {children}
    </MotionConfig>
  );
}
