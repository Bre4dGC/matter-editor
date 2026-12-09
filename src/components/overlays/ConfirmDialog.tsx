import { Dialog } from '@base-ui/react/dialog';
import { AlertTriangle } from 'lucide-react';
import { m } from 'motion/react';

import { useMotionPreferences } from '@/motion';
import { useUiStore } from '@/store/useUiStore';

export function ConfirmDialog() {
  const req = useUiStore((s) => s.confirmDialog);
  const { variants } = useMotionPreferences();

  return (
    <Dialog.Root
      open={Boolean(req)}
      onOpenChange={(next) => {
        if (!next && req) useUiStore.getState().resolveConfirm('cancel');
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-[var(--md-sys-color-scrim)]" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(34rem,92vw)] outline-none">
          {req && (
            <m.div
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants.overlay}
              className="rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-6 shadow-[var(--md-sys-elevation-3)] text-[var(--md-sys-color-on-surface)] space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={`flex items-center justify-center w-11 h-11 rounded-[var(--md-sys-shape-corner-large)] shrink-0 ${
                    req.destructive
                      ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                      : 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                  }`}
                >
                  <AlertTriangle size="1.54rem" />
                </div>
                <div className="space-y-1.5">
                  <Dialog.Title className="m3-emphasized-headline text-[1.31rem] leading-snug">
                    {req.title}
                  </Dialog.Title>
                  <Dialog.Description className="text-[1rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
                    {req.message}
                  </Dialog.Description>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => useUiStore.getState().resolveConfirm('cancel')}
                  className="m3-morph-pill px-4 h-9 text-[1rem] font-medium text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
                >
                  {req.cancelLabel ?? 'Cancel'}
                </button>
                {req.secondaryLabel && (
                  <button
                    type="button"
                    onClick={() => useUiStore.getState().resolveConfirm('secondary')}
                    className="m3-morph-pill px-4 h-9 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-[1rem] font-medium cursor-pointer"
                  >
                    {req.secondaryLabel}
                  </button>
                )}
                <button
                  type="button"
                  autoFocus
                  onClick={() => useUiStore.getState().resolveConfirm('confirm')}
                  className={`m3-morph-pill px-5 h-9 text-[1rem] font-semibold cursor-pointer ${
                    req.destructive
                      ? 'bg-[var(--md-sys-color-error)] text-[var(--md-sys-color-on-error)]'
                      : 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                  }`}
                >
                  {req.confirmLabel}
                </button>
              </div>
            </m.div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
