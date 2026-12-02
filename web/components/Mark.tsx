/** Two rings holding one center: ownership held together. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="12" cy="16" r="8.5" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="20" cy="16" r="8.5" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="16" cy="16" r="2.2" fill="currentColor" />
    </svg>
  );
}
