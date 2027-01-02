package app.dice.updates;

import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;

/** Follows a version from the start of the app until it is ready, and goes back if it is not. One for each process. */
final class Runs {

    /** How long a version may be on the screen before it is ready. The storage may take 10 seconds of it. */
    static final long TIME = 30_000;
    static final long NEVER = -1;

    private final Folders folders;
    private final int apk;
    private final Folders.Filling pageOfApk;
    private final Consumer<Exception> log;
    /** What failed in this process. */
    private final Set<Integer> avoid = new HashSet<>();
    private Memory memory;
    private Choice.Run run;
    private boolean isOnTrial;
    private boolean hasAnswered;
    private boolean hasGoneBack;

    Runs(Folders folders, int apk, Folders.Filling pageOfApk, Consumer<Exception> log) {
        this.folders = folders;
        this.apk = apk;
        this.pageOfApk = pageOfApk;
        this.log = log;
        Memory before = Memory.EMPTY;
        try {
            folders.tidy(apk);
            before = folders.memory();
        } catch (RuntimeException problem) {
            log.accept(problem);
        }
        memory = before.afterProcessStart();
        hasGoneBack = before.running() != 0 && memory.failuresOf(before.running()) >= Choice.TRIES;
        if (!memory.equals(before)) remember(memory);
    }

    /** Which version to show. `isOpened`: someone opened the app. If not, Android only makes the same screen again. */
    synchronized Choice.Run start(boolean isOpened) {
        if (run != null && !isOpened) return run;
        run = choice();
        hasAnswered = false;
        while (run.isTrial() && run.canGoBack() && !remember(memory.withRunning(run.version()))) {
            // What we cannot write down, we would try for ever.
            avoid.add(run.version());
            run = choice();
        }
        isOnTrial = run.isTrial() && run.canGoBack();
        if (!isOnTrial) memory = memory.withRunning(0);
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
        return Math.max(0, TIME - memory.waitedOf(run.version()));
    }

    /** It was on the screen for so long. Someone who leaves did not see a failure. */
    synchronized void paused(long time) {
        if (!isOnTrial) return;
        int version = run.version();
        remember(memory.withRunning(0).withWaited(version, memory.waitedOf(version) + time));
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

    /**
     * The page is there, and says what the storage answered. `true` if it has to go back, as with {@link #fail}. A page can say this
     * whenever it likes, so it changes nothing but the version that we started ourselves, and only while that one may be here.
     */
    synchronized boolean answered(String version, String answer) {
        if (run == null || !version.equals(Version.nameOf(run.version())) || !isHere()) return false;
        int worth = Choice.worthOf(answer);
        if (isOnTrial && worth < memory.worth()) return fail();
        // One time that the storage did not work says nothing about the next version. Only the first answer after a start does.
        if (hasAnswered && worth == 0) return false;
        hasAnswered = true;
        isOnTrial = false;
        Memory ready = memory.withRunning(0).withWaited(0, 0).withWorth(worth).withoutFailuresUpTo(run.version());
        boolean isKept = keep();
        // Without room the older ones stay, and the next start tries again.
        if (run.isApk()) ready = ready.withApkReady(isKept ? 0 : run.version());
        if (!ready.equals(memory)) remember(ready);
        return false;
    }

    /** Not any more when it came with a stolen key, see {@link Folders#distrustFrom}. */
    private boolean isHere() {
        return run.isApk() || folderOfRun() != null;
    }

    private Folder folderOfRun() {
        return folders.all().stream().filter(one -> one.version() == run.version()).findAny().orElse(null);
    }

    /**
     * Gives the version that works a folder with the mark, and only then takes the older ones away. Of the APK it is a copy, to go back
     * to after the next APK.
     */
    private boolean keep() {
        try {
            Folder folder = folderOfRun();
            if (folder == null || !folder.isReady()) {
                if (run.isApk()) folders.add(run.version(), true, pageOfApk);
                folders.markReady(run.version());
            }
            folders.removeBelow(run.version());
            return true;
        } catch (IOException | RuntimeException problem) {
            log.accept(problem);
            return false;
        }
    }

    /** Gives versions that failed another chance. */
    synchronized void forgive() {
        avoid.clear();
        remember(memory.withoutFailuresUpTo(Integer.MAX_VALUE));
    }

    synchronized void searched(long time) {
        remember(memory.withSearched(time));
    }

    synchronized long searched() {
        return memory.searched();
    }

    synchronized boolean isOnTrial() {
        return isOnTrial;
    }

    /** What a new version has to be higher than. */
    synchronized int version() {
        return run == null || !isHere() ? 0 : run.version();
    }

    /** What a restart would show instead of this version, or 0. */
    synchronized int next() {
        int next = choice().version();
        return run != null && next > version() ? next : 0;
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

    /** Whatever is wrong with the folders, the app opens with what is in the APK. Then it can still get a repair. */
    private Choice.Run choice() {
        try {
            return Choice.of(apk, folders.all(), memory, avoid);
        } catch (RuntimeException problem) {
            log.accept(problem);
            return new Choice.Run(apk, true, false, false);
        }
    }

    /** `false` without room. Then it is still right until the process ends. */
    private boolean remember(Memory next) {
        memory = next;
        try {
            return folders.remember(next);
        } catch (RuntimeException problem) {
            log.accept(problem);
            return false;
        }
    }
}
