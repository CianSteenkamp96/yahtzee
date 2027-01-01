package app.dice.updates;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import app.dice.updates.Choice.Run;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.Test;

public class ChoiceTest {

    private static Folder ready(int version) {
        return new Folder(version, true, true);
    }

    private static Folder fresh(int version) {
        return new Folder(version, false, true);
    }

    private static Run choose(int apk, Memory memory, Folder... folders) {
        return Choice.of(apk, Arrays.asList(folders), memory, Set.of());
    }

    private static Memory failed(int version, int times) {
        return Memory.EMPTY.withFailures(Map.of(version, times));
    }

    /** What runs: which version, out of the APK or not, on trial or not, and if there is something to go back to. */
    private static void assertRuns(Run run, int version, boolean isApk, boolean isTrial, boolean canGoBack) {
        assertEquals(new Run(version, isApk, isTrial, canGoBack), run);
    }

    @Test
    public void afterAFirstInstallTheFilesInTheApkRunHoweverOftenTheyFail() {
        assertRuns(choose(5, Memory.EMPTY), 5, true, true, false);
        assertRuns(choose(5, failed(5, 9)), 5, true, true, false);
        assertRuns(Choice.of(5, List.of(), Memory.EMPTY, Set.of(5)), 5, true, true, false);
    }

    @Test
    public void theHighestVersionThatWasReadyRunsAndAHigherOneIsOnTrial() {
        assertRuns(choose(5, Memory.EMPTY, ready(5)), 5, false, false, false);
        assertRuns(choose(5, Memory.EMPTY, ready(5), fresh(6)), 6, false, true, true);
        assertRuns(choose(5, Memory.EMPTY, ready(7), ready(5), fresh(6)), 7, false, false, false);
    }

    @Test
    public void aDownloadCanGoBackToAnApkThatWasNeverReady() {
        assertRuns(choose(5, Memory.EMPTY, fresh(6)), 6, false, true, true);
        assertRuns(choose(5, failed(6, 2), fresh(6)), 5, true, true, false);
    }

    @Test
    public void afterOneFailureItIsTriedOnceMoreAndNotInTheSameRun() {
        Folder[] both = { ready(5), fresh(6) };
        assertRuns(Choice.of(5, Arrays.asList(both), failed(6, 1), Set.of(6)), 5, false, false, false);
        assertRuns(choose(5, failed(6, 1), both), 6, false, true, true);
        assertRuns(choose(5, failed(6, 2), both), 5, false, false, false);
    }

    @Test
    public void aRepairIsTriedAfterAVersionThatFailed() {
        assertRuns(choose(5, failed(6, 2), ready(5), fresh(6), fresh(7)), 7, false, true, true);
    }

    @Test
    public void aHigherApkIsOnTrialToo() {
        assertRuns(choose(7, Memory.EMPTY, ready(5)), 7, true, true, true);
        assertRuns(choose(7, failed(7, 2), ready(5)), 5, false, false, false);
    }

    @Test
    public void anApkPutOnTopByHandDoesNotBringBackItsOlderFiles() {
        assertRuns(choose(5, Memory.EMPTY, ready(6)), 6, false, false, false);
        assertRuns(choose(6, Memory.EMPTY, ready(6)), 6, false, false, false);
    }

    @Test
    public void anApkThatCouldNotBeCopiedStaysTheWorkingOne() {
        Memory noted = Memory.EMPTY.withApkReady(7);
        assertRuns(choose(7, noted, ready(5)), 7, true, false, false);
        assertRuns(choose(7, noted, ready(5), fresh(8)), 8, false, true, true);
        assertRuns(choose(7, noted.withFailures(Map.of(8, 2)), ready(5), fresh(8)), 7, true, false, false);
        // Of an older APK, so it says nothing about this one.
        assertRuns(choose(8, noted, ready(5)), 8, true, true, true);
    }

    @Test
    public void withoutAnyMemoryTheHighestReadyVersionStillRuns() {
        assertRuns(choose(5, Memory.read("nonsense\n\u0000=x\nfailed.x=y\nworth=many"), ready(6), ready(5)), 6, false, false, false);
    }

    @Test
    public void theAnswerOfTheStorageMustBeWorthAsMuchAsTheLastOne() {
        String[] answers = { "ready", "none", "no-storage", "newer", "broken" };
        int[] worth = { 2, 1, 0, 0, 0 };
        for (int index = 0; index < answers.length; index++) assertEquals(worth[index], Choice.worthOf(answers[index]));
        assertEquals(0, Choice.worthOf("something else"));
    }

    @Test
    public void onlyAHigherVersionIsNew() {
        List<Folder> folders = List.of(ready(5), fresh(7));
        assertFalse(Choice.isNew(7, false, 5, folders));
        assertFalse(Choice.isNew(6, false, 5, folders));
        assertTrue(Choice.isNew(8, false, 5, folders));
        assertFalse(Choice.isNew(5, false, 5, List.of()));
        assertFalse(Choice.isNew(4, true, 5, List.of()));
    }

    @Test
    public void theAppKeyGoesBeforeAFalseHighVersionOfAStolenUpdateKey() {
        Folder stolen = new Folder(999, true, true);
        Folder ours = new Folder(6, true, false);
        assertFalse(Choice.isNew(8, false, 5, List.of(stolen)));
        assertTrue(Choice.isNew(8, true, 5, List.of(stolen)));
        assertFalse(Choice.isNew(6, true, 5, List.of(stolen, ours)));
        assertFalse(Choice.isNew(5, true, 5, List.of(stolen)));
    }
}
