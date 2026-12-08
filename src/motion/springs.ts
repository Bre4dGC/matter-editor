import type { Transition } from 'motion/react';

/**
 * Material 3 Expressive Motion Scheme spring presets for Motion (`domMax`).
 * Spatial springs allow gentle expressive overshoot on movement/shape;
 * effects springs are critically damped (zero overshoot) for opacity/color.
 */
export const M3_SPRING = {
  expressiveFastSpatial: {
    type: 'spring',
    stiffness: 560,
    damping: 32,
    mass: 0.72,
  },
  expressiveDefaultSpatial: {
    type: 'spring',
    stiffness: 380,
    damping: 29,
    mass: 0.88,
  },
  expressiveSlowSpatial: {
    type: 'spring',
    stiffness: 240,
    damping: 26,
    mass: 1.0,
  },
  expressiveFastEffects: {
    type: 'spring',
    stiffness: 620,
    damping: 48,
    mass: 0.7,
  },
  expressiveDefaultEffects: {
    type: 'spring',
    stiffness: 440,
    damping: 42,
    mass: 0.85,
  },
} as const satisfies Record<string, Transition>;
