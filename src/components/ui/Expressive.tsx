import { AnimatePresence, LayoutGroup, m } from 'motion/react';
import { useId, type ComponentType, type ReactNode } from 'react';

import { useMotionPreferences } from '@/motion';

/**
 * Shared Material 3 Expressive building blocks for side panels
 * (Explorer-aligned header, springy buttons, segmented control, disclosure, empty art).
 * All movement flows through the central motion tokens in `@/motion`.
 */

export function PanelHeader({
  title,
  badge,
  trailing,
}: {
  title: string;
  badge?: ReactNode;
  trailing?: ReactNode;
}) {
  const { variants } = useMotionPreferences();
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-3.5 pt-2.5 pb-2 shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0 pl-1">
          <m.span
            initial="initial"
            animate="animate"
            variants={variants.pop}
            className="w-2 h-2 rounded-full bg-[var(--md-sys-color-primary)] shrink-0 opacity-85"
          />
          <span className="m3-emphasized-title text-[0.95rem] text-[var(--md-sys-color-on-surface)] truncate">
            {title}
          </span>
          <AnimatePresence initial={false}>{badge}</AnimatePresence>
        </div>
        {trailing && <div className="flex items-center gap-1.5 shrink-0">{trailing}</div>}
      </div>
      <div className="mx-3.5 border-b border-[var(--md-sys-color-outline-variant)] opacity-60 shrink-0" />
    </>
  );
}

/** Small tonal count badge that pops in/out with a bounce. */
export function CountBadge({ children }: { children: ReactNode }) {
  const { transitions, isOff } = useMotionPreferences();
  return (
    <m.span
      layout={!isOff}
      initial={isOff ? false : { scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={isOff ? undefined : { scale: 0.5, opacity: 0 }}
      transition={transitions.bounce}
      className="px-2 py-0.5 rounded-full text-[0.75rem] tabular-nums font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
    >
      {children}
    </m.span>
  );
}

type ButtonTone = 'filled' | 'tonal' | 'ghost' | 'outline';

const TONE_CLASS: Record<ButtonTone, string> = {
  filled:
    'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] shadow-[var(--md-sys-elevation-1)]',
  tonal:
    'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]',
  ghost:
    'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-on-surface)]',
  outline:
    'border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-on-surface)]',
};

/** Pill button that grows on hover and squishes into a squircle on press (spring). */
export function SpringButton({
  tone = 'tonal',
  className = '',
  children,
  ...rest
}: {
  tone?: ButtonTone;
  className?: string;
  children: ReactNode;
} & Omit<
  React.ComponentPropsWithoutRef<'button'>,
  'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart' | 'children' | 'className'
>) {
  const { isFull, transitions } = useMotionPreferences();
  return (
    <m.button
      type="button"
      whileHover={isFull && !rest.disabled ? { scale: 1.04 } : undefined}
      whileTap={isFull && !rest.disabled ? { scale: 0.94, borderRadius: '0.8rem' } : undefined}
      transition={transitions.micro}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full cursor-pointer select-none disabled:opacity-40 disabled:cursor-default transition-colors ${TONE_CLASS[tone]} ${className}`}
      {...rest}
    >
      {children}
    </m.button>
  );
}

/** Round icon button with spring hover/press feedback. */
export function SpringIconButton({
  label,
  danger = false,
  className = '',
  children,
  ...rest
}: {
  label: string;
  danger?: boolean;
  className?: string;
  children: ReactNode;
} & Omit<
  React.ComponentPropsWithoutRef<'button'>,
  'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart' | 'children' | 'className' | 'aria-label'
>) {
  const { isFull, transitions } = useMotionPreferences();
  return (
    <m.button
      type="button"
      aria-label={label}
      whileHover={isFull && !rest.disabled ? { scale: 1.12 } : undefined}
      whileTap={isFull && !rest.disabled ? { scale: 0.86, borderRadius: '0.6rem' } : undefined}
      transition={transitions.micro}
      className={`inline-flex items-center justify-center rounded-full cursor-pointer text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] disabled:opacity-40 transition-colors ${
        danger ? 'hover:text-[var(--md-sys-color-error)]' : 'hover:text-[var(--md-sys-color-primary)]'
      } ${className}`}
      {...rest}
    >
      {children}
    </m.button>
  );
}

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
}

/**
 * M3 Expressive segmented control with a spring-sliding selection pill.
 * Renders real `<button aria-pressed>` elements so semantics/tests stay intact.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  buttonClassName = 'h-6 px-2 text-[0.75rem]',
}: {
  value: T;
  options: Array<SegmentOption<T> & { icon?: ReactNode }>;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
  buttonClassName?: string;
}) {
  const groupId = useId();
  const { isOff, transitions } = useMotionPreferences();
  return (
    <LayoutGroup id={groupId}>
      <div
        role="group"
        aria-label={ariaLabel}
        className={`grid gap-0.5 p-0.5 rounded-full bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/55 ${className}`}
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((item) => {
          const active = value === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(item.id)}
              className={`relative inline-flex items-center justify-center gap-1 rounded-full cursor-pointer transition-colors ${buttonClassName} ${
                active
                  ? 'text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] font-medium'
              }`}
            >
              {active &&
                (isOff ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                  />
                ) : (
                  <m.span
                    layoutId="segment-pill"
                    transition={transitions.bounce}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                  />
                ))}
              <span className="relative z-10 inline-flex items-center gap-1 min-w-0">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

/** Height-spring disclosure. Content mounts only while open. */
export function Collapse({ open, children, className = '' }: { open: boolean; children: ReactNode; className?: string }) {
  const { transitions } = useMotionPreferences();
  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={transitions.disclosure}
          className={`overflow-hidden ${className}`}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Organic blob art for empty states: bounces in, then idles with a very slow, tiny float.
 */
export function EmptyArt({ icon: Icon }: { icon: ComponentType<{ className?: string; strokeWidth?: number }> }) {
  const { isFull, variants } = useMotionPreferences();
  return (
    <m.div
      initial="initial"
      animate="animate"
      variants={variants.pop}
      className="relative flex items-center justify-center w-14 h-14"
    >
      <m.div
        className="absolute inset-0"
        animate={isFull ? { rotate: [0, 6, -4, 0], y: [0, -2, 0, 0] } : undefined}
        transition={isFull ? { duration: 9, repeat: Infinity, ease: 'easeInOut' } : undefined}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true" className="w-full h-full text-[var(--md-sys-color-tertiary-container)]">
          <path
            fill="currentColor"
            d="M50 4 C64 4, 70 12, 82 18 C94 24, 96 36, 92 50 C96 64, 94 76, 82 82 C70 88, 64 96, 50 96 C36 96, 30 88, 18 82 C6 76, 4 64, 8 50 C4 36, 6 24, 18 18 C30 12, 36 4, 50 4 Z"
          />
        </svg>
      </m.div>
      <Icon
        className="absolute w-[1.6rem] h-[1.6rem] text-[var(--md-sys-color-on-tertiary-container)]"
        strokeWidth={1.85}
      />
    </m.div>
  );
}
