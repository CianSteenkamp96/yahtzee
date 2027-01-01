import type { AppUpdates, Update } from '../platform/android-updates.ts';

/** What the start says about a new version, and the button to use it. Nothing when there is nothing to do or to know. */
export function NewVersion(props: {
  update: Update | null;
  onUse: () => void;
  onAllow: () => void;
}) {
  const said = props.update && noteOf(props.update);
  if (!said) return null;
  return (
    <div class="new-version" role="status">
      <p>{said.text}</p>
      {said.button && (
        <button
          type="button"
          class="button button-quiet"
          onClick={said.button === ALLOW ? props.onAllow : props.onUse}
        >
          {said.button}
        </button>
      )}
    </div>
  );
}

const ALLOW = 'Allow updates';

function noteOf(update: Update): { text: string; button?: string } | null {
  const { next, isApk, isAllowed, result, failed, isJustBack } = update;
  if (result === 'space') {
    return {
      text: 'There is a new version, but this phone is too full. Free up some space first.',
    };
  }
  if (next && !isApk) return { text: 'There is a new version.', button: 'Restart now' };
  if (next && !isAllowed) {
    return {
      text: 'There is a new version. Android first asks, only once, if this app may install its own updates. Switch that on, and come back.',
      button: ALLOW,
    };
  }
  if (next) return { text: `${APK_TEXT[result ?? ''] ?? APK_TEXT['']}`, button: 'Update' };
  if (failed && isJustBack) {
    return {
      text: `Version ${failed} did not start. So this is the one that worked before, with all your games.`,
    };
  }
  return null;
}

const APK_TEXT: Readonly<Record<string, string>> = {
  '': 'There is a new version. Android asks if you want it, and closes the app. Your games stay.',
  no: 'Not updated. You can do it whenever you like. Your games stay.',
  'not-installed':
    'Android did not install the new version. This one keeps working, and you can try again.',
};

/** In About: if this is the newest version, and a way to look. */
export const LookForVersion = (props: { updates: AppUpdates; update: Update | null }) => (
  <div class="new-version">
    <button
      type="button"
      class="button button-quiet"
      aria-disabled={props.update?.isLooking ?? false}
      onClick={() => props.update?.isLooking || props.updates.look()}
    >
      Look for a new version
    </button>
    <p role="status">{props.update && answerOf(props.update)}</p>
    {props.update?.isLow && (
      <p>This phone is almost full. Your games are safer with some more space.</p>
    )}
  </div>
);

function answerOf({ isLooking, next, result, failed }: Update): string {
  if (isLooking) return 'Looking…';
  if (next) return `Version ${next} is here. You can use it from the start.`;
  switch (result) {
    case 'newest':
      return 'You have the newest version.';
    case 'connection':
      return 'Could not look. Are you online, and is the date of this phone right?';
    case 'refused':
      return 'The new version is not right, so the app did not take it. Look again later.';
    case 'space':
      return 'There is a new version, but this phone is too full. Free up some space, and look again.';
    case 'too-old':
      return 'The newest version needs a newer Android. This one keeps working.';
    default:
      return failed ? `Version ${failed} did not start. Look again to give it another try.` : '';
  }
}
