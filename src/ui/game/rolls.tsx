import { REGULAR_ROLLS } from '../../game/index.ts';
import './rolls.css';

const DOTS = Array.from({ length: REGULAR_ROLLS }, (_, index) => index);

/** A dot for each regular roll of a turn. The ones that are used are faint. */
export const Rolls = ({ left }: { left: number }) => (
  <span class="rolls">
    <span class="unseen">
      , {left} {left === 1 ? 'roll' : 'rolls'} left
    </span>
    {DOTS.map((dot) => (
      <i key={dot} class={dot < left ? '' : 'rolls-used'} />
    ))}
  </span>
);
