import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';

import { useMotionPreferences } from '@/motion';
import { useUiStore } from '@/store/useUiStore';

export function ToastHost() {
  const toasts = useUiStore((s) => s.toasts);
  const { variants } = useMotionPreferences();

  return (
    <div
      aria-live="polite"
      className="fixed bottom-11 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isError = toast.variant === 'error';
          const isSuccess = toast.variant === 'success';
          return (
            <m.div
              key={toast.id}
              role="status"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants.toast}
              className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-[var(--md-sys-shape-corner-large-increased)] shadow-[var(--md-sys-elevation-2)] ${
                isError
                  ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                  : isSuccess
                    ? 'bg-[var(--md-sys-color-success-container)] text-[var(--md-sys-color-on-success-container)]'
                    : 'bg-[var(--md-sys-color-inverse-surface)] text-[var(--md-sys-color-inverse-on-surface)]'
              }`}
            >
              {isError ? (
                <AlertCircle size="1.23rem" className="shrink-0 mt-0.5" />
              ) : isSuccess ? (
                <CheckCircle2 size="1.23rem" className="shrink-0 mt-0.5" />
              ) : (
                <Info size="1.23rem" className="shrink-0 mt-0.5 text-[var(--md-sys-color-inverse-primary)]" />
              )}

              <div className="flex-1 min-w-0">
                <div className="text-[0.96rem] font-semibold leading-snug">{toast.title}</div>
                {toast.description && (
                  <div className="text-[0.885rem] opacity-85 mt-0.5 break-words">
                    {toast.description}
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => useUiStore.getState().dismissToast(toast.id)}
                className="opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X size="1.08rem" />
              </button>
            </m.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
