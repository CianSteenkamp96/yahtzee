import type { ComponentChildren } from 'preact';
import type { Die } from '../../game/index.ts';
import { ROWS } from '../../game/index.ts';
import type { Scores, Statistics } from '../../stats/index.ts';
import type { DiceSkin } from '../dice/index.ts';
import { DiePicture } from '../dice/index.ts';
import { ROW_NAMES } from '../game/words.ts';
import { BotIcon } from '../icons.tsx';
import { count, share, time } from './words.ts';

/** Everything below the graph. */

type Of = { statistics: Statistics };
type Named = readonly [name: string, value: ComponentChildren];

const Section = ({ name, children }: { name: string; children: ComponentChildren }) => (
  <section class="stats-section">
    <h2>{name}</h2>
    {children}
  </section>
);

/** A few big numbers next to each other. */
const Tiles = ({ tiles }: { tiles: readonly Named[] }) => (
  <dl class="stats-tiles">
    {tiles.map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

const Lines = ({ lines }: { lines: readonly Named[] }) => (
  <dl class="stats-lines">
    {lines.map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

const Table = (props: {
  columns: readonly string[];
  rows: readonly (readonly [name: string, ...values: string[]])[];
}) => (
  <table class="stats-table">
    <thead>
      <tr>
        <td />
        {props.columns.map((column) => (
          <th key={column} scope="col">
            {column}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {props.rows.map(([name, ...values]) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          {props.columns.map((column, index) => (
            <td key={column}>{values[index]}</td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

const SCORES: readonly (readonly [string, (scores: Scores) => string])[] = [
  ['Average', ({ average }) => `${Math.round(average)}`],
  ['Lowest', ({ lowest }) => `${lowest}`],
  ['Upper bonus', ({ upperBonuses, games }) => share(upperBonuses, games)],
];

/** With and without saved rolls stand next to each other, never as one number. */
export function ScoresOf({ scores }: { scores: Statistics['scores'] }) {
  const { without, with: withSaved } = scores;
  const only = without ?? withSaved;
  return (
    <Section name="Scores">
      {without && withSaved ? (
        <Table
          columns={['Without saved', 'With saved']}
          rows={SCORES.map(([name, of]) => [name, of(without), of(withSaved)])}
        />
      ) : (
        only && <Tiles tiles={SCORES.map(([name, of]) => [name, of(only)])} />
      )}
    </Section>
  );
}

export function Games({ statistics: { played, alone, against } }: Of) {
  const kinds = against
    ? ([
        ['Against bots', against.bots],
        ['Against people', against.people],
        ['Against people and bots', against.mixed],
      ] as const)
    : [];
  const sum = (result: 'won' | 'lost') =>
    count(kinds.reduce((total, [, tally]) => total + tally[result], 0));
  return (
    <Section name="Games">
      <Tiles
        tiles={[
          ['Played', count(played)],
          ...(against ? [['Won', sum('won')] as const, ['Lost', sum('lost')] as const] : []),
        ]}
      />
      <ul class="stats-kinds">
        {kinds
          .filter(([, { won, lost }]) => won + lost > 0)
          .map(([name, { won, lost }]) => (
            <li key={name}>
              <span>{name}</span>{' '}
              <span>
                {count(won)} won, {count(lost)} lost
              </span>
              <i style={{ '--part': won / (won + lost) }} />
            </li>
          ))}
        {alone > 0 && (
          <li>
            <span>Alone</span> <span>{alone === 1 ? '1 game' : `${count(alone)} games`}</span>
          </li>
        )}
      </ul>
    </Section>
  );
}

const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function AgainstOthers({
  against,
  times,
}: {
  against: NonNullable<Statistics['against']>;
  times: NonNullable<Statistics['times']>;
}) {
  const { streak, longestWon, longestLost, mostPlayers, hardestBot } = against;
  return (
    <Section name="Against others">
      <Lines
        lines={[
          [streak.isWon ? 'Winning streak now' : 'Losing streak now', count(streak.games)],
          ['Longest winning streak', count(longestWon)],
          ['Longest losing streak', count(longestLost)],
          ['Longest game', time(times.longest)],
          ['Shortest game', time(times.shortest)],
          ['Total time', time(times.total)],
          ['Biggest table', `${mostPlayers} players`],
          [
            'Hardest bot beaten',
            hardestBot ? (
              <>
                <BotIcon size={16} /> {LEVELS[hardestBot]}
              </>
            ) : (
              'None yet'
            ),
          ],
        ]}
      />
    </Section>
  );
}

export function DiceCount({ statistics, skin }: Of & { skin: DiceSkin }) {
  const { yahtzees, mostYahtzees, faces } = statistics;
  const all = faces.reduce((sum, times) => sum + times, 0);
  const most = Math.max(...faces);
  return (
    <Section name="Dice">
      <Tiles
        tiles={[
          ['Yahtzees', count(yahtzees)],
          ['Most in one game', count(mostYahtzees)],
        ]}
      />
      <ul class="stats-faces" aria-label="How often each number came up">
        {faces.map((times, index) => {
          const face = (index + 1) as Die;
          return (
            <li key={face}>
              <span class="unseen">{face}: </span>
              <span>{((100 * times) / all).toFixed(1)}%</span>
              <i style={{ '--part': times / most }} />
              <DiePicture value={face} index={index} skin={skin} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export const Rows = ({ statistics: { rows, played } }: Of) => (
  <Section name="Rows">
    <Table
      columns={['Average', 'Scored 0']}
      rows={ROWS.map((row) => [
        ROW_NAMES[row],
        rows[row].average.toFixed(1),
        share(rows[row].zeros, played),
      ])}
    />
  </Section>
);

export const SavedRolls = ({ most, used, games }: NonNullable<Statistics['savedRolls']>) => (
  <Section name="Saved rolls">
    <Lines
      lines={[
        ['Most saved at once', count(most)],
        ['Used', count(used)],
        ['Used in a game, on average', (used / games).toFixed(1)],
      ]}
    />
  </Section>
);
