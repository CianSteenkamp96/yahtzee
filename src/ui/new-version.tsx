import type { AppUpdates, Update } from '../platform/android-updates.ts';

type Props = {
  update: Update | null;
  onUse: () => void;
  onAllow: () => void;
};

/** Says if there is a new version, and has the button to use it. Nothing when there is nothing to do or to know. */
export function NewVersion({ update, ...actions }: Props) {
  const note = update && noteOf(update);
  if (!note) return null;
  return (
    <div class="new-version" role="status">
      <p>{note.text}</p>
      {note.button && (
        <button type="button" class="button button-quiet" onClick={actions[note.does ?? 'onUse']}>
          {note.button}
        </button>
      )}
    </div>
  );
}

type Note = { text: string; button?: string; does?: 'onUse' | 'onAllow' };

/** What can be done goes before what went wrong. */
function noteOf({ next, isApk, mayInstall, result, failed, hasGoneBack }: Update): Note | null {
  if (next && !isApk) return { text: 'There is a new version.', button: 'Restart now' };
  if (next && !mayInstall) {
    return {
      text: 'There is a new version. First let this app install its own updates, and come back. Android asks this only once.',
      button: 'Allow updates',
      does: 'onAllow',
    };
  }
  if (next) return { text: APK_TEXT[result ?? ''] ?? NEW_APK, button: 'Update' };
  switch (result) {
    case 'full':
      return {
        text: 'There is a new version, but this phone is too full. Free up some space first.',
      };
    case 'not-installed':
      return {
        text: 'Android did not install the new version. This one keeps working. To try again, look for a new version in About.',
      };
  }
  if (!failed || !hasGoneBack) return null;
  return {
    text: `Version ${failed} did not start. So this is the one that worked before, with all your games.`,
  };
}

const NEW_APK =
  'There is a new version. Android asks if you want it, and closes the app. Your games stay.';
const APK_TEXT: Readonly<Record<string, string>> = {
  declined: 'Not updated. You can do it whenever you like. Your games stay.',
  full: 'This phone is too full for the new version. Free up some space, and try again.',
};

/** In About: if this is the newest version, and a way to search. */
export const SearchVersion = (props: { updates: AppUpdates; update: Update | null }) => (
  <div class="new-version">
    <button
      type="button"
      class="button button-quiet"
      aria-disabled={props.update?.isSearching ?? false}
      onClick={() => props.update?.isSearching || props.updates.search()}
    >
      Look for a new version
    </button>
    <p role="status">{props.update && answerOf(props.update)}</p>
    {props.update?.isAlmostFull && (
      <p>This phone is almost full. Your games are safer with some more space.</p>
    )}
  </div>
);

function answerOf({ isSearching, next, result, failed }: Update): string {
  if (isSearching) return 'Looking…';
  if (next) return `Version ${next} is here. You can use it from the start.`;
  switch (result) {
    case 'connection':
      return 'Could not look. Are you online, and is the date of this phone right?';
    case 'refused':
      return 'The new version is not right, so the app did not take it. Look again later.';
    case 'full':
      return 'There is a new version, but this phone is too full. Free up some space, and look again.';
    case 'old-android':
      return 'The newest version needs a newer Android. This one keeps working.';
    case 'not-installed':
      return 'Android did not install the new version. Look again to give it another try.';
  }
  if (failed) return `Version ${failed} did not start. Look again to give it another try.`;
  return result === 'newest' ? 'You have the newest version.' : '';
}
