package app.dice.updates;

import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Follows a version from the start of the app until it is ready, and goes back if it is not. One for each process. */
final class Runs {

    /** How long a version may be on the screen before it is ready. The storage may take 10 seconds of it. */
    static final long TIME = 30_000;
    static final long NEVER = -1;

    private final Folders folders;
    private final int apk;
    private final Folders.Filling pageOfApk;
    /** What failed in this process. */
    private final Set<Integer> avoid = new HashSet<>();
    private Memory memory;
    private Choice.Run run;
    private boolean isOnTrial;
    private boolean hasGoneBack;

    Runs(Folders folders, int apk, Folders.Filling pageOfApk) {
        this.folders = folders;
        this.apk = apk;
        this.pageOfApk = pageOfApk;
        folders.tidy();
        Memory before = folders.memory();
        memory = before.afterProcessStart();
        hasGoneBack = before.running() != 0 && memory.failuresOf(before.running()) >= Choice.TRIES;
        if (!memory.equals(before)) folders.remember(memory);
    }

    /** Which version to show. `isOpened`: someone opened the app. If not, Android only makes the same screen again. */
    synchronized Choice.Run start(boolean isOpened) {
        if (run != null && !isOpened) return run;
        run = choice();
        while (run.isTrial() && run.canGoBack() && !folders.remember(memory.withRunning(run.version()))) {
            // What we cannot write down, we would try for ever.
            avoid.add(run.version());
            run = choice();
        }
        isOnTrial = run.isTrial() && run.canGoBack();
        if (isOnTrial) memory = memory.withRunning(run.version());
        return run;
    }

    /** The next {@link #start} takes the newest. */
    synchronized void startNext() {
        run = null;
    }

    /** It is on the screen. Gives how long it still has, or {@link #NEVER}. */
    synchronized long resumed() {
        if (!isOnTrial) return NEVER;
        remember(memory.withRunning(run.version()));
        return Math.max(0, TIME - memory.waited());
    }

    /** It was on the screen for so long. Someone who leaves did not see a failure. */
    synchronized void paused(long time) {
        if (isOnTrial) remember(memory.withRunning(0).withWaited(memory.waited() + time));
    }

    /** It crashed, or took too long. `true` if the next {@link #start} shows another version. */
    synchronized boolean fail() {
        if (!isOnTrial) return false;
        avoid.add(run.version());
        remember(memory.withOneMoreFailure(run.version()));
        isOnTrial = false;
        hasGoneBack = true;
        run = null;
        return true;
    }

    /** The page is there, and says what the storage answered. `true` if it has to go back, as with {@link #fail}. */
    synchronized boolean answered(String version, String answer) {
        if (run == null || !version.equals(Version.nameOf(run.version()))) return false;
        int worth = Choice.worthOf(answer);
        if (isOnTrial && worth < memory.worth()) return fail();
        isOnTrial = false;
        Memory ready = memory.withRunning(0).withWaited(0).withWorth(worth).withoutFailuresUpTo(run.version());
        boolean isKept = keep();
        // Without room the older ones stay, and the next start tries again.
        if (run.isApk()) ready = ready.withApkReady(isKept ? 0 : run.version());
        if (!ready.equals(memory)) remember(ready);
        if (isKept) folders.removeBelow(run.version());
        return false;
    }

    /** Gives the version that works a folder with the mark. */
    private boolean keep() {
        int version = run.version();
        List<Folder> all = folders.all();
        if (all.stream().anyMatch(one -> one.version() == version && one.isReady())) return true;
        try {
            if (all.stream().noneMatch(one -> one.version() == version)) folders.add(version, true, pageOfApk);
            folders.markReady(version);
            return true;
        } catch (IOException problem) {
            return false;
        }
    }

    /** Gives versions that failed another chance. */
    synchronized void forgive() {
        avoid.clear();
        remember(memory.withoutFailuresUpTo(Integer.MAX_VALUE));
    }

    synchronized void looked(long time) {
        remember(memory.withLooked(time));
    }

    synchronized long looked() {
        return memory.looked();
    }

    synchronized boolean isOnTrial() {
        return isOnTrial;
    }

    synchronized int version() {
        return run == null ? 0 : run.version();
    }

    /** What a restart would show instead of this version, or 0. */
    synchronized int next() {
        int next = choice().version();
        return run != null && next > run.version() ? next : 0;
    }

    /** A higher version that is here and did not start, or 0. */
    synchronized int failed() {
        if (run == null) return 0;
        return memory.failures().keySet().stream().mapToInt(one -> one).filter(one -> one > run.version()).max().orElse(0);
    }

    /** If that was just now, so that the app has to say it. */
    synchronized boolean hasGoneBack() {
        return hasGoneBack && failed() != 0;
    }

    private Choice.Run choice() {
        return Choice.of(apk, folders.all(), memory, avoid);
    }

    /** Without room it is still right until the process ends. */
    private void remember(Memory next) {
        memory = next;
        folders.remember(next);
    }
}
