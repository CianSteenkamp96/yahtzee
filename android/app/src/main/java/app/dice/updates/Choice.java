package app.dice.updates;

import java.util.List;
import java.util.Set;
import java.util.TreeSet;

/** Decides which version runs. It looks at nothing but what it is given. */
final class Choice {

    /** After so many failures a version waits until someone asks for it again. */
    static final int TRIES = 2;

    /**
     * @param isApk     its files are the ones in the APK
     * @param isTrial   it was never ready on this phone
     * @param canGoBack there is something else to run when it does not start
     */
    record Run(int version, boolean isApk, boolean isTrial, boolean canGoBack) {}

    private Choice() {}

    /** `avoid`: what already failed since the app was opened. */
    static Run of(int apk, List<Folder> folders, Memory memory, Set<Integer> avoid) {
        int working = memory.apkReady() == apk ? apk : 0;
        TreeSet<Integer> others = new TreeSet<>(Set.of(apk));
        for (Folder folder : folders) {
            if (folder.isReady()) working = Math.max(working, folder.version());
            else others.add(folder.version());
        }
        boolean isApkWorking = working == apk && folders.stream().noneMatch(one -> one.isReady() && one.version() == apk);

        for (int version : others.descendingSet()) {
            if (version <= working) break;
            // With nothing to go back to, the APK always runs.
            boolean isLast = working == 0 && version == apk;
            if (isLast) return new Run(apk, true, true, false);
            boolean isSkipped = avoid.contains(version) || memory.failuresOf(version) >= TRIES;
            boolean isApk = version == apk && folders.stream().noneMatch(one -> one.version() == apk);
            if (!isSkipped) return new Run(version, isApk, true, true);
        }
        return working == 0 ? new Run(apk, true, true, false) : new Run(working, isApkWorking, false, false);
    }

    /**
     * What an answer of the storage is worth. A new version must do at least as well as the last one. So it cannot lose sight of a
     * game, and on a phone where the storage is broken anyway it can still be a repair.
     */
    static int worthOf(String answer) {
        return switch (answer) {
            case "ready" -> 2;
            case "none" -> 1;
            default -> 0;
        };
    }

    /** Only something higher than all we have is new. The app key does not count what came with the update key, which can be stolen. */
    static boolean isNew(int version, boolean isByAppKey, int apk, List<Folder> folders) {
        return version > apk && folders.stream().noneMatch(one -> one.version() >= version && !(isByAppKey && one.isByUpdateKey()));
    }
}
