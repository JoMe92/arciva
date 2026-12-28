/**
 * Marks everything that comes from the AI and not from the user: the frame a camera shows
 * around what it has found. Not a star or a sparkle, which every other AI has.
 */
export const AiMark = ({ className = 'h-3 w-3' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3.5 8.5V6.2a2.7 2.7 0 0 1 2.7-2.700h2.300M15.500 3.500h2.300a2.700 2.700 0 0 1 2.700 2.700v2.300M20.500 15.500v2.300a2.700 2.700 0 0 1-2.700 2.700h-2.300M8.500 20.500H6.200a2.700 2.700 0 0 1-2.700-2.700v-2.300" />
    <circle cx="12" cy="12" r="3.200" fill="currentColor" stroke="none" />
  </svg>
)
