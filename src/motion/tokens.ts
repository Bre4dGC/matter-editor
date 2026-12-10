import type { Transition } from 'motion/react';

import type { EffectiveMotionLevel, ProjectTransitionStyle } from '@/store/useSettingsStore';

/**
 * Centralized Living Motion System tokens for Matter.
 * Spatial springs provide cohesive tactile continuity on movement/shape changes;
 * effects transitions remain critically damped with zero overshoot.
 */
export const INSTANT_TRANSITION: Transition = { duration: 0 };

export const REDUCED_TRANSITION: Transition = {
  duration: 0.11,
  ease: [0.2, 0, 0, 1],
};

export const MOTION_SPRINGS = {
  micro: {
    type: 'spring',
    stiffness: 640,
    damping: 38,
    mass: 0.6,
  },
  navIndicator: {
    type: 'spring',
    stiffness: 580,
    damping: 36,
    mass: 0.66,
  },
  iconMorph: {
    type: 'spring',
    stiffness: 560,
    damping: 32,
    mass: 0.68,
  },
  tabIndicator: {
    type: 'spring',
    stiffness: 560,
    damping: 35,
    mass: 0.68,
  },
  disclosure: {
    height: { type: 'spring', stiffness: 560, damping: 40, mass: 0.62, restDelta: 0.5, restSpeed: 10 },
    opacity: { duration: 0.1 },
  },
  /** Slightly under-damped spatial spring: tactile settle for chips, icons, empty-state art. */
  bounce: {
    type: 'spring',
    stiffness: 460,
    damping: 21,
    mass: 0.72,
  },
  /** Critically damped list-item spring for staggered entrances and reorders. */
  listItem: {
    type: 'spring',
    stiffness: 520,
    damping: 34,
    mass: 0.7,
  },
  sheet: {
    type: 'spring',
    stiffness: 410,
    damping: 34,
    mass: 0.84,
  },
  overlay: {
    type: 'spring',
    stiffness: 450,
    damping: 34,
    mass: 0.78,
  },
  workspaceExpressive: {
    type: 'spring',
    stiffness: 390,
    damping: 32,
    mass: 0.82,
  },
  workspaceSubtle: {
    duration: 0.16,
    ease: [0.2, 0, 0, 1],
  },
  paneCrossfade: {
    duration: 0.14,
    ease: [0.2, 0, 0, 1],
  },
} as const satisfies Record<string, Transition>;

export interface ResolvedMotionTransitions {
  micro: Transition;
  navIndicator: Transition;
  iconMorph: Transition;
  tabIndicator: Transition;
  disclosure: Transition;
  bounce: Transition;
  listItem: Transition;
  sheet: Transition;
  overlay: Transition;
  workspace: Transition;
  paneCrossfade: Transition;
}

export function getMotionTransitions(
  effectiveMotion: EffectiveMotionLevel,
  projectStyle: ProjectTransitionStyle,
): ResolvedMotionTransitions {
  if (effectiveMotion === 'off') {
    return {
      micro: INSTANT_TRANSITION,
      navIndicator: INSTANT_TRANSITION,
      iconMorph: INSTANT_TRANSITION,
      tabIndicator: INSTANT_TRANSITION,
      disclosure: INSTANT_TRANSITION,
      bounce: INSTANT_TRANSITION,
      listItem: INSTANT_TRANSITION,
      sheet: INSTANT_TRANSITION,
      overlay: INSTANT_TRANSITION,
      workspace: INSTANT_TRANSITION,
      paneCrossfade: INSTANT_TRANSITION,
    };
  }

  if (effectiveMotion === 'reduced') {
    return {
      micro: REDUCED_TRANSITION,
      navIndicator: REDUCED_TRANSITION,
      iconMorph: REDUCED_TRANSITION,
      tabIndicator: REDUCED_TRANSITION,
      disclosure: { height: { duration: 0.12, ease: [0.2, 0, 0, 1] }, opacity: { duration: 0.1 } },
      bounce: REDUCED_TRANSITION,
      listItem: REDUCED_TRANSITION,
      sheet: REDUCED_TRANSITION,
      overlay: REDUCED_TRANSITION,
      workspace: REDUCED_TRANSITION,
      paneCrossfade: REDUCED_TRANSITION,
    };
  }

  return {
    micro: MOTION_SPRINGS.micro,
    navIndicator: MOTION_SPRINGS.navIndicator,
    iconMorph: MOTION_SPRINGS.iconMorph,
    tabIndicator: MOTION_SPRINGS.tabIndicator,
    disclosure: MOTION_SPRINGS.disclosure,
    bounce: MOTION_SPRINGS.bounce,
    listItem: MOTION_SPRINGS.listItem,
    sheet: MOTION_SPRINGS.sheet,
    overlay: MOTION_SPRINGS.overlay,
    workspace:
      projectStyle === 'expressive'
        ? MOTION_SPRINGS.workspaceExpressive
        : MOTION_SPRINGS.workspaceSubtle,
    paneCrossfade: MOTION_SPRINGS.paneCrossfade,
  };
}
