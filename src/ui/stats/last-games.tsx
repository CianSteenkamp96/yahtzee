import type { LastGame } from '../../stats/index.ts';
import { scaleOf } from './scale.ts';
import { saysGame } from './words.ts';

type Props = {
  /** From old to new, at least two. */
  games: readonly LastGame[];
  /** Marks each game with or without saved rolls. */
  showsKind: boolean;
};

const WIDTH = 320;
const HEIGHT = 128;
/** Where the lines start, next to their numbers. */
const LEFT = 38;
/** Room for half a dot, and for half a number. */
const EDGE = 8;

/** The scores of the last games as a line. It uses the colour of the text, so it is clear in every theme. */
export function LastGames({ games, showsKind }: Props) {
  const scores = games.map(({ score }) => score);
  const lines = scaleOf(scores);
  const low = lines[0] ?? 0;
  const high = lines.at(-1) ?? 1;
  const across = (index: number) =>
    LEFT + EDGE + (index * (WIDTH - LEFT - 2 * EDGE)) / (games.length - 1);
  const down = (score: number) => EDGE + ((high - score) * (HEIGHT - 2 * EDGE)) / (high - low);
  const kinds = [false, true].filter((kind) =>
    games.some(({ withSavedRolls }) => withSavedRolls === kind),
  );
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return (
    <figure class="last-games">
      <figcaption>
        <span>Last {games.length} games</span>
        <span>Latest: {scores.at(-1)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        {lines.map((line) => (
          <g key={line}>
            <path class="last-games-scale" d={`M${LEFT} ${down(line)}H${WIDTH}`} />
            <text x={LEFT - 6} y={down(line) + 4}>
              {line}
            </text>
          </g>
        ))}
        {kinds.length === 1 && (
          <path class="last-games-average" d={`M${LEFT} ${down(average)}H${WIDTH}`} />
        )}
        <path d={`M${scores.map((score, index) => `${across(index)} ${down(score)}`).join('L')}`} />
        {games.map(({ id, score, withSavedRolls }, index) => (
          <circle
            key={id}
            class={showsKind && withSavedRolls ? 'last-games-open' : undefined}
            cx={across(index)}
            cy={down(score)}
            r={index === games.length - 1 ? 5.5 : 3.5}
          />
        ))}
      </svg>
      {/* An average of both kinds would mix them. */}
      <p class="last-games-key">
        {showsKind &&
          kinds.map((kind) => (
            <span key={kind}>
              <i class={kind ? 'last-games-open' : ''} />
              {kind ? 'With saved rolls' : 'Without saved rolls'}
            </span>
          ))}
        {kinds.length === 1 && (
          <span>
            <i class="last-games-dash" />
            Average of these {Math.round(average)}
          </span>
        )}
      </p>
      <ol class="unseen" aria-label="Scores of the last games, from old to new">
        {games.map((game) => (
          <li key={game.id}>{saysGame(game, showsKind)}</li>
        ))}
      </ol>
    </figure>
  );
}
