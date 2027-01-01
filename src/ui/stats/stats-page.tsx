import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Dice } from '../../game/index.ts';
import type { FinishedResult } from '../../session/index.ts';
import type { Filter, Statistics } from '../../stats/index.ts';
import { statisticsOf } from '../../stats/index.ts';
import type { DiceSkin } from '../dice/index.ts';
import { DiceRow, MenuPage } from '../page.tsx';
import { LastGames } from './last-games.tsx';
import { AgainstOthers, DiceCount, Games, Rows, SavedRolls, ScoresOf } from './sections.tsx';
import './stats.css';
import { count, savedRollsWords } from './words.ts';

type Props = {
  skin: DiceSkin;
  /** Every finished game on this device. */
  read: () => Promise<FinishedResult>;
  onBack: () => void;
  onStart: () => void;
};

const TITLE = 'Statistics';
const ONES: Dice = [1, 1, 1, 1, 1];
const TROUBLES = {
  'no-storage': {
    title: 'Your games cannot be read now',
    text: 'Nothing is changed or removed. Maybe this is a private window, or the storage is busy.',
  },
  newer: {
    title: 'Update first',
    text: 'The games on this device are from a newer version of this app. They are all kept.',
  },
};

/** Counts again each time it opens, because nothing that was counted is kept. See decision 0012. */
export function StatsPage({ skin, read, onBack, onStart }: Props) {
  const [result, setResult] = useState<FinishedResult | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const load = () => {
    setResult(null);
    void read().then(setResult);
  };
  useEffect(load, []);
  const games = result?.ok ? result.games : null;
  const statistics = useMemo(() => games && statisticsOf(games, filter), [games, filter]);

  if (!result) {
    return (
      <MenuPage title={TITLE} hero={<DiceRow dice={ONES} skin={skin} />} onBack={onBack}>
        <p class="lead page-late">Counting your games</p>
      </MenuPage>
    );
  }
  if (!result.ok) {
    const { title, text } = TROUBLES[result.reason];
    return (
      <MenuPage
        title={TITLE}
        hero={<DiceRow dice={ONES} skin={skin} />}
        onBack={onBack}
        foot={
          <button type="button" class="button" onClick={load}>
            Try again
          </button>
        }
      >
        <div role="alert">
          <p class="lead">{title}</p>
          <p>{text}</p>
        </div>
      </MenuPage>
    );
  }
  const howMany = result.unreadable === 1 ? '1 game' : `${count(result.unreadable)} games`;
  const unreadable = result.unreadable > 0 && (
    <p class="stats-note">{howMany} cannot be read by this version. Nothing is removed.</p>
  );
  const hasOnlyUnreadable = result.unreadable > 0 && result.games.length === 0;
  if (!statistics || statistics.played === 0) {
    return (
      <MenuPage
        title={TITLE}
        hero={<DiceRow dice={ONES} skin={skin} />}
        showsHero
        onBack={onBack}
        foot={
          <button type="button" class="button" onClick={onStart}>
            Start a game
          </button>
        }
      >
        {hasOnlyUnreadable ? (
          <>
            <p class="lead">This version cannot read your games</p>
            <p>
              {howMany} {result.unreadable === 1 ? 'is' : 'are'} kept on this device. Maybe a newer
              version of the app can count {result.unreadable === 1 ? 'it' : 'them'}.
            </p>
          </>
        ) : (
          <>
            <p class="lead">Nothing to count yet</p>
            <p>
              Finish a game, and your scores, your wins and your luck with the dice show up here.
            </p>
            {result.games.length > 0 && (
              <p>The games so far had statistics for nobody. You choose that before a game.</p>
            )}
            {unreadable}
          </>
        )}
      </MenuPage>
    );
  }
  const { against, times, last, hasBothKinds } = statistics;
  return (
    <MenuPage
      class="stats"
      title={TITLE}
      hero={
        <>
          {hasBothKinds && <FilterChoice filter={filter} onChange={setFilter} />}
          <Highest statistics={statistics} />
          {last.length > 1 && <LastGames games={last} showsKind={hasBothKinds} />}
        </>
      }
      showsHero
      onBack={onBack}
    >
      <ScoresOf scores={statistics.scores} />
      <Games statistics={statistics} />
      {against && times && <AgainstOthers against={against} times={times} />}
      <DiceCount statistics={statistics} skin={skin} />
      <Rows statistics={statistics} />
      {statistics.savedRolls && <SavedRolls {...statistics.savedRolls} />}
      {unreadable}
    </MenuPage>
  );
}

const FILTERS = [
  ['all', 'All games', 'All games'],
  ['without', 'Without saved', 'Without saved rolls'],
  ['with', 'With saved', 'With saved rolls'],
] as const;

const FilterChoice = (props: { filter: Filter; onChange: (filter: Filter) => void }) => (
  <fieldset class="stats-filter">
    <legend class="unseen">Which games</legend>
    {FILTERS.map(([id, name, label]) => (
      <label key={id}>
        <input
          type="radio"
          name="filter"
          aria-label={label}
          checked={id === props.filter}
          onChange={() => props.onChange(id)}
        />
        <span>{name}</span>
      </label>
    ))}
  </fieldset>
);

/** The first thing to see. With and without saved rolls are two scores. */
function Highest({ statistics: { scores, hasBothKinds } }: { statistics: Statistics }) {
  const shown = [scores.without, scores.with].flatMap((each) => (each ? [each] : []));
  const isWide = shown.some(({ highest }) => highest > 999);
  return (
    <div class={`stats-highest ${isWide ? 'stats-highest-wide' : ''}`}>
      {shown.map((each) => (
        <p key={each === scores.with}>
          <b>{each.highest}</b>{' '}
          <span>
            {hasBothKinds || scores.with
              ? `Highest ${savedRollsWords(each === scores.with)}`
              : 'Highest score'}
          </span>
        </p>
      ))}
    </div>
  );
}
