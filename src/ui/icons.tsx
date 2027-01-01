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

const SHAPES = {
  back: 'M13.5 4l-7 7 7 7',
  next: 'M8.5 4l7 7-7 7',
  up: 'M11 17V5M5.5 10.5L11 5l5.5 5.5',
  down: 'M6 9l5 5 5-5',
  add: 'M11 5v12M5 11h12',
  chart: 'M4 18v-6M11 18V4M18 18V8',
  remove: 'M6 6l10 10M16 6L6 16',
} as const;

export const Icon = ({ name, size = 20 }: Props & { name: keyof typeof SHAPES }) => (
  <svg
    {...common}
    aria-hidden="true"
    class="icon"
    width={size}
    height={size}
    viewBox="0 0 22 22"
    stroke-width="2"
  >
    <path d={SHAPES[name]} />
  </svg>
);
