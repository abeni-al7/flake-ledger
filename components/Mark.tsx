/** Brand mark: a scorecard diamond with one red error cell. Authored SVG. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="21" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 5.5 18.5 12 12 18.5 5.5 12Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="15.5" y="15.5" width="5" height="5" fill="#d23a4a" />
    </svg>
  );
}

export function ExtIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4.5 2.5H2.5v7h7v-2M7 1.5h3.5V5M10.5 1.5 5.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}
