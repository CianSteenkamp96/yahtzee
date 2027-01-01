import './rolls.css';

/** A dot for each regular roll of a turn. The ones that are used are faint. */
export const Rolls = ({ left }: { left: number }) => (
  <span class="rolls">
    <span class="unseen">
      , {left} {left === 1 ? 'roll' : 'rolls'} left
    </span>
    {[0, 1, 2].map((dot) => (
      <i key={dot} class={dot < left ? '' : 'rolls-used'} />
    ))}
  </span>
);
