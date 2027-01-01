type Props = { size?: number };
const common = {
  fill: 'none',
  stroke: 'currentColor',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
} as const;

export const MenuIcon = ({ size = 22 }: Props) => (
  <svg
    {...common}
    aria-hidden="true"
    class="icon"
    width={size}
    height={size}
    viewBox="0 0 22 22"
    stroke-width="2"
  >
    <path d="M3 7h16M3 15h16" />
  </svg>
);

/** Bots always have this next to their name. */
export const BotIcon = ({ size = 13 }: Props) => (
  <svg
    {...common}
    aria-hidden="true"
    class="icon"
    width={size}
    height={size}
    viewBox="0 0 12 12"
    stroke-width="1.3"
  >
    <rect x="1.5" y="4" width="9" height="6.5" rx="2" />
    <path d="M6 4V1.5M4.2 6.6v1.2M7.8 6.6v1.2" />
  </svg>
);

export const LockIcon = ({ size = 15 }: Props) => (
  <svg
    {...common}
    aria-hidden="true"
    class="icon"
    width={size}
    height={size}
    viewBox="0 0 12 12"
    stroke-width="1.3"
  >
    <rect x="2" y="5.5" width="8" height="5" rx="1.3" />
    <path d="M4 5.5V3.8a2 2 0 0 1 4 0v1.7" />
  </svg>
);
