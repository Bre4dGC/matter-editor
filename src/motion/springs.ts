import type { Transition } from 'motion/react';

import { MOTION_SPRINGS } from './tokens';

/**
 * Legacy preset map preserved cleanly atop centralized MOTION_SPRINGS.
 */
export const M3_SPRING = {
  expressiveFastSpatial: MOTION_SPRINGS.iconMorph,
  expressiveDefaultSpatial: MOTION_SPRINGS.sheet,
  expressiveSlowSpatial: MOTION_SPRINGS.workspaceExpressive,
  expressiveFastEffects: MOTION_SPRINGS.paneCrossfade,
  expressiveDefaultEffects: MOTION_SPRINGS.workspaceSubtle,
} as const satisfies Record<string, Transition>;
