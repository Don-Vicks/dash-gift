// The crown for the biggest catch on the party screen: inline SVG in the text colour, 1em, no emoji or image file.
// Decorative only (aria-hidden): the text next to it says who holds the crown.
export function CrownIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" className={className}>
      <path d="M2 7l5 4.5L12 4l5 7.5L22 7l-2 11H4z" />
      <rect x="4" y="19" width="16" height="2" rx="1" />
    </svg>
  );
}
