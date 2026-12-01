'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cardVariants } from '@/lib/motion';

type RevealTag = 'div' | 'section' | 'header' | 'article';

/**
 * Staggered entrance for a top-level block of a screen (hero, KPI strip, card …).
 * Renders the element itself (no extra wrapper), so existing CSS selectors keep working.
 * `index` orders the stagger; the delay is capped in lib/motion.ts so deep pages never feel slow.
 * Runs once on mount only — data refreshes re-render the block without replaying the animation.
 */
export function Reveal({
  as = 'div',
  index = 0,
  className,
  children,
  ...aria
}: {
  as?: RevealTag;
  index?: number;
  className?: string;
  children?: ReactNode;
  'aria-label'?: string;
  'aria-live'?: 'off' | 'polite' | 'assertive';
}) {
  const Tag = motion[as] as unknown as typeof motion.div;
  return (
    <Tag className={className} variants={cardVariants} custom={index} initial="hidden" animate="visible" {...aria}>
      {children}
    </Tag>
  );
}
