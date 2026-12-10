import type { Variants } from 'motion/react';

import type { EffectiveMotionLevel, ProjectTransitionStyle } from '@/store/useSettingsStore';
import {
  INSTANT_TRANSITION,
  MOTION_SPRINGS,
  REDUCED_TRANSITION,
} from './tokens';

export function createOverlayVariants(effectiveMotion: EffectiveMotionLevel): Variants {
  if (effectiveMotion === 'off') {
    return {
      initial: { opacity: 1, y: 0, scale: 1 },
      animate: { opacity: 1, y: 0, scale: 1, transition: INSTANT_TRANSITION },
      exit: { opacity: 0, transition: INSTANT_TRANSITION },
    };
  }
  if (effectiveMotion === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_TRANSITION },
      exit: { opacity: 0, transition: REDUCED_TRANSITION },
    };
  }
  return {
    initial: { opacity: 0, y: -10, scale: 0.965 },
    animate: { opacity: 1, y: 0, scale: 1, transition: MOTION_SPRINGS.overlay },
    exit: { opacity: 0, y: -6, scale: 0.975, transition: MOTION_SPRINGS.paneCrossfade },
  };
}

export function createToastVariants(effectiveMotion: EffectiveMotionLevel): Variants {
  if (effectiveMotion === 'off') {
    return {
      initial: { opacity: 1, y: 0, scale: 1 },
      animate: { opacity: 1, y: 0, scale: 1, transition: INSTANT_TRANSITION },
      exit: { opacity: 0, transition: INSTANT_TRANSITION },
    };
  }
  if (effectiveMotion === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_TRANSITION },
      exit: { opacity: 0, transition: REDUCED_TRANSITION },
    };
  }
  return {
    initial: { opacity: 0, y: 12, scale: 0.94 },
    animate: { opacity: 1, y: 0, scale: 1, transition: MOTION_SPRINGS.micro },
    exit: { opacity: 0, y: 8, scale: 0.95, transition: MOTION_SPRINGS.paneCrossfade },
  };
}

export function createTabVariants(effectiveMotion: EffectiveMotionLevel): Variants {
  if (effectiveMotion === 'off') {
    return {
      initial: { opacity: 1, scale: 1 },
      animate: { opacity: 1, scale: 1, transition: INSTANT_TRANSITION },
      exit: { opacity: 0, transition: INSTANT_TRANSITION },
    };
  }
  if (effectiveMotion === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_TRANSITION },
      exit: { opacity: 0, transition: REDUCED_TRANSITION },
    };
  }
  return {
    initial: { opacity: 0, scale: 0.92, y: 2 },
    animate: { opacity: 1, scale: 1, y: 0, transition: MOTION_SPRINGS.tabIndicator },
    exit: { opacity: 0, scale: 0.92, transition: MOTION_SPRINGS.paneCrossfade },
  };
}

export function createPaneVariants(effectiveMotion: EffectiveMotionLevel): Variants {
  if (effectiveMotion === 'off') {
    return {
      initial: { opacity: 1, x: 0 },
      animate: { opacity: 1, x: 0, transition: INSTANT_TRANSITION },
      exit: { opacity: 0, transition: INSTANT_TRANSITION },
    };
  }
  if (effectiveMotion === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_TRANSITION },
      exit: { opacity: 0, transition: REDUCED_TRANSITION },
    };
  }
  return {
    initial: { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0, transition: MOTION_SPRINGS.paneCrossfade },
    exit: { opacity: 0, y: -3, transition: { duration: 0.1 } },
  };
}

/** Staggered container for lists / panel sections. */
export function createStaggerVariants(effectiveMotion: EffectiveMotionLevel): Variants {
  const stagger = effectiveMotion === 'full' ? 0.03 : 0;
  return {
    initial: {},
    animate: { transition: { staggerChildren: stagger, delayChildren: 0.02 } },
    exit: {},
  };
}

/** Spring-driven list item: rises, scales and fades in; compresses slightly on exit. */
export function createListItemVariants(effectiveMotion: EffectiveMotionLevel): Variants {
  if (effectiveMotion === 'off') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1, transition: INSTANT_TRANSITION },
      exit: { opacity: 0, transition: INSTANT_TRANSITION },
    };
  }
  if (effectiveMotion === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_TRANSITION },
      exit: { opacity: 0, transition: REDUCED_TRANSITION },
    };
  }
  return {
    initial: { opacity: 0, y: 10, scale: 0.97 },
    animate: { opacity: 1, y: 0, scale: 1, transition: MOTION_SPRINGS.listItem },
    exit: { opacity: 0, scale: 0.96, transition: { duration: 0.12, ease: [0.3, 0, 0.8, 0.15] } },
  };
}

/** Bouncy pop for icons / empty-state art. */
export function createPopVariants(effectiveMotion: EffectiveMotionLevel): Variants {
  if (effectiveMotion !== 'full') {
    return {
      initial: { opacity: effectiveMotion === 'off' ? 1 : 0, scale: 1 },
      animate: { opacity: 1, scale: 1, transition: effectiveMotion === 'off' ? INSTANT_TRANSITION : REDUCED_TRANSITION },
    };
  }
  return {
    initial: { opacity: 0, scale: 0.6, rotate: -8 },
    animate: { opacity: 1, scale: 1, rotate: 0, transition: MOTION_SPRINGS.bounce },
  };
}

export function createWorkspaceTreeVariants(
  effectiveMotion: EffectiveMotionLevel,
  style: ProjectTransitionStyle,
): Variants {
  if (effectiveMotion === 'off') {
    return {
      initial: { opacity: 1, y: 0 },
      animate: { opacity: 1, y: 0, transition: INSTANT_TRANSITION },
      exit: { opacity: 0, transition: INSTANT_TRANSITION },
    };
  }
  if (effectiveMotion === 'reduced' || style === 'subtle') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.14, ease: [0.2, 0, 0, 1] } },
      exit: { opacity: 0, transition: { duration: 0.1 } },
    };
  }
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0, transition: MOTION_SPRINGS.workspaceExpressive },
    exit: { opacity: 0, y: -6, transition: { duration: 0.11, ease: [0.3, 0, 0.8, 0.15] } },
  };
}

export function createProjectCardVariants(
  effectiveMotion: EffectiveMotionLevel,
  style: ProjectTransitionStyle,
): Variants {
  if (effectiveMotion === 'off') {
    return {
      initial: { opacity: 1, y: 0, scale: 1 },
      animate: { opacity: 1, y: 0, scale: 1, transition: INSTANT_TRANSITION },
      exit: { opacity: 0, transition: INSTANT_TRANSITION },
    };
  }
  if (effectiveMotion === 'reduced' || style === 'subtle') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_TRANSITION },
      exit: { opacity: 0, transition: REDUCED_TRANSITION },
    };
  }
  return {
    initial: { opacity: 0, y: 10, scale: 0.94 },
    animate: { opacity: 1, y: 0, scale: 1, transition: MOTION_SPRINGS.workspaceExpressive },
    exit: { opacity: 0, y: -6, scale: 0.96, transition: { duration: 0.18, ease: [0.3, 0, 0.8, 0.15] } },
  };
}
