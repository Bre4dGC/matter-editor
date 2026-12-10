import { useMemo } from 'react';

import { useSettingsStore } from '@/store/useSettingsStore';
import { getMotionTransitions } from './tokens';
import {
  createListItemVariants,
  createOverlayVariants,
  createPaneVariants,
  createPopVariants,
  createStaggerVariants,
  createProjectCardVariants,
  createTabVariants,
  createToastVariants,
  createWorkspaceTreeVariants,
} from './variants';

export function useMotionPreferences() {
  const motionPreference = useSettingsStore((s) => s.settings.motionPreference);
  const effectiveMotion = useSettingsStore((s) => s.effectiveMotion);
  const projectTransitionStyle = useSettingsStore((s) => s.settings.projectTransitionStyle);

  return useMemo(() => {
    const transitions = getMotionTransitions(effectiveMotion, projectTransitionStyle);
    const variants = {
      overlay: createOverlayVariants(effectiveMotion),
      toast: createToastVariants(effectiveMotion),
      tab: createTabVariants(effectiveMotion),
      pane: createPaneVariants(effectiveMotion),
      stagger: createStaggerVariants(effectiveMotion),
      listItem: createListItemVariants(effectiveMotion),
      pop: createPopVariants(effectiveMotion),
      workspaceTree: createWorkspaceTreeVariants(effectiveMotion, projectTransitionStyle),
      projectCard: createProjectCardVariants(effectiveMotion, projectTransitionStyle),
    };
    return {
      motionPreference,
      effectiveMotion,
      projectTransitionStyle,
      isFull: effectiveMotion === 'full',
      isReduced: effectiveMotion === 'reduced',
      isOff: effectiveMotion === 'off',
      transitions,
      variants,
    };
  }, [motionPreference, effectiveMotion, projectTransitionStyle]);
}
