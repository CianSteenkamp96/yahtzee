import type { CSSProperties } from 'preact';
import './celebration.css';

const PIECES = Array.from({ length: 18 }, (_, index) => {
  const around = index * 137.5;
  return {
    '--side': `${Math.sin((around * Math.PI) / 180) * (70 + (index % 5) * 22)}px`,
    '--up': `${-80 - ((index * 47) % 110)}px`,
    '--spin': `${around * 2 - 900}deg`,
    '--late': `${(index % 6) * 25}ms`,
  } as CSSProperties;
});

/** Paper flies up from the middle and falls down. Only decoration: it is in nobody's way. */
export const Celebration = () => (
  <span class="celebration" aria-hidden="true">
    {PIECES.map((style, index) => (
      <i key={index} style={style} />
    ))}
  </span>
);
