export function MatterLogo({ size = 20 }: { size?: number | string }) {
  const scaledSize = typeof size === 'number' ? `${(size / 13).toFixed(3)}rem` : size;
  return (
    <svg
      width={scaledSize}
      height={scaledSize}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="6.5"
        fill="var(--md-sys-color-primary-container)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="1.4"
      />
      <path
        d="M6.75 16.5V7.5L12 13.1L17.25 7.5V16.5"
        stroke="var(--md-sys-color-on-primary-container)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
