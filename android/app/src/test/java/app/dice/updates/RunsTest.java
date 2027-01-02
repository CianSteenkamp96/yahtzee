package app.dice.updates;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.List;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** What happens from opening the app until a version is ready, or is not. */
public class RunsTest {

    private static final int OLD = 2_000_000;
    private static final int NEW = 2_000_001;
    private static final int REPAIR = 2_000_002;

    @Rule
    public TemporaryFolder place = new TemporaryFolder();

    private File root;
    private Folders folders;
    private boolean isFull;
    private int problems;
    private Runs app;

    @Before
    public void opened() {
        root = new File(place.getRoot(), "versions");
        folders = new Folders(root);
        app = process(OLD);
    }

    /** The app after Android started it from nothing. */
    private Runs process(int apk) {
        return new Runs(folders, apk, this::page, problem -> problems++);
    }

    private void page(File target) throws IOException {
        if (isFull) throw new IOException("Full");
        Files.write(new File(target, "index.html").toPath(), new byte[] { 1 });
    }

    private void download(int version) throws IOException {
        folders.add(version, false, this::page);
    }

    private static String name(int version) {
        return Version.nameOf(version);
    }

    /** An app in which the old version works, with a game, and a new one is there. */
    private void oldWorksAndNewIsThere() throws IOException {
        app.start(true);
        app.answered(name(OLD), "ready");
        download(NEW);
        app = process(OLD);
    }

    @Test
    public void afterAFirstInstallTheApkRunsAndIsKeptInAFolder() {
        assertEquals(OLD, app.start(true).version());
        assertEquals(Runs.NEVER, app.resumed());
        app.answered(name(OLD), "none");
        assertEquals(List.of(new Folder(OLD, true, false)), folders.all());
        assertFalse(process(OLD).start(true).isTrial());
    }

    @Test
    public void aNewVersionRunsAtTheNextStartAndOnlyThenTheOldOneGoes() throws IOException {
        app.start(true);
        app.answered(name(OLD), "ready");
        download(NEW);
        // Android makes the screen again, for example for another font size. That is no new start.
        assertEquals(OLD, app.start(false).version());
        assertEquals(NEW, app.start(true).version());
        assertEquals(2, folders.all().size());
        app.answered(name(NEW), "ready");
        assertEquals(List.of(new Folder(NEW, true, true)), folders.all());
        assertEquals(Runs.NEVER, app.resumed());
    }

    @Test
    public void theButtonStartsItInTheSameProcess() throws IOException {
        oldWorksAndNewIsThere();
        folders.remember(folders.memory().withFailure(NEW, 2));
        app = process(OLD);
        assertEquals(OLD, app.start(true).version());
        assertEquals(0, app.next());
        app.forgive();
        assertEquals(NEW, app.next());
        assertEquals(OLD, app.start(false).version());
        app.startNext();
        assertEquals(NEW, app.start(false).version());
        assertEquals(0, app.next());
    }

    @Test
    public void aVersionThatIsNotReadyInTimeGoesBackAtOnceAndStopsAfterTwoTries() throws IOException {
        oldWorksAndNewIsThere();
        app.start(true);
        assertEquals(Runs.TIME, app.resumed());
        assertTrue(app.fail());
        assertEquals(OLD, app.start(false).version());
        assertEquals(NEW, app.failed());
        assertTrue(app.hasGoneBack());
        // It is not offered as new either, until someone asks.
        assertEquals(0, app.next());
        app.forgive();
        assertEquals(NEW, app.next());
        app.startNext();
        app.start(false);
        app.fail();
        app.start(false);

        app = process(OLD);
        assertEquals(NEW, app.start(true).version());
        app.fail();
        app = process(OLD);
        assertEquals(OLD, app.start(true).version());
        assertEquals(NEW, app.failed());
        assertFalse(app.hasGoneBack());

        download(REPAIR);
        assertEquals(REPAIR, app.next());
        assertEquals(REPAIR, app.start(true).version());
        app.answered(name(REPAIR), "ready");
        assertEquals(0, app.failed());
    }

    @Test
    public void aProcessThatDiesTwiceOnTheScreenGoesBack() throws IOException {
        oldWorksAndNewIsThere();
        for (int time = 0; time < 2; time++) {
            assertEquals(NEW, app.start(true).version());
            app.resumed();
            app = process(OLD);
        }
        assertEquals(OLD, app.start(true).version());
        assertTrue(app.hasGoneBack());
    }

    @Test
    public void leavingIsNoFailureButTheTimeCounts() throws IOException {
        oldWorksAndNewIsThere();
        for (int time = 0; time < 2; time++) {
            app.start(true);
            app.resumed();
            app.paused(10_000);
            app = process(OLD);
        }
        assertEquals(NEW, app.start(true).version());
        assertEquals(10_000, app.resumed());
        assertEquals(0, folders.memory().failuresOf(NEW));
        // Even when nobody ever waits long enough.
        app.paused(10_000);
        app.start(true);
        assertEquals(0, app.resumed());
    }

    @Test
    public void onlyItsOwnNumberMakesAVersionReady() throws IOException {
        oldWorksAndNewIsThere();
        app.start(true);
        assertFalse(app.answered(name(OLD), "ready"));
        assertTrue(app.isOnTrial());
    }

    @Test
    public void aVersionThatCannotReadTheGameGoesBack() throws IOException {
        oldWorksAndNewIsThere();
        app.start(true);
        assertTrue(app.answered(name(NEW), "none"));
        assertEquals(OLD, app.start(false).version());
        assertEquals(1, folders.memory().failuresOf(NEW));
    }

    @Test
    public void onAPhoneWhereTheStorageBrokeARepairStillComesIn() throws IOException {
        oldWorksAndNewIsThere();
        app.start(true);
        assertTrue(app.answered(name(NEW), "no-storage"));
        app.start(false);
        // The old one cannot do it either. So it says nothing about the new one.
        assertFalse(app.answered(name(OLD), "no-storage"));
        app = process(OLD);
        assertEquals(NEW, app.start(true).version());
        assertFalse(app.answered(name(NEW), "no-storage"));
        assertFalse(app.isOnTrial());
    }

    @Test
    public void whenTheAttemptCannotBeWrittenDownThereIsNoTrial() throws IOException {
        oldWorksAndNewIsThere();
        // Something in the way, so that the memory cannot be written.
        assertTrue(new File(root, "new-memory/in-the-way").mkdirs());
        assertEquals(OLD, app.start(true).version());
        // And it did not fail either.
        assertTrue(new File(root, "new-memory/in-the-way").delete() && new File(root, "new-memory").delete());
        app.searched(1);
        process(OLD);
        assertEquals(0, folders.memory().failuresOf(NEW));
    }

    @Test
    public void anApkThatCannotBeCopiedWorksAndIsCopiedLater() throws IOException {
        app.start(true);
        app.answered(name(OLD), "ready");
        app = process(NEW);
        assertTrue(app.start(true).isApk());
        isFull = true;
        assertFalse(app.answered(name(NEW), "ready"));
        assertEquals(List.of(new Folder(OLD, true, false)), folders.all());

        app = process(NEW);
        assertEquals(NEW, app.start(true).version());
        // So a slow start brings nothing back.
        assertEquals(Runs.NEVER, app.resumed());
        isFull = false;
        app.answered(name(NEW), "ready");
        assertEquals(List.of(new Folder(NEW, true, false)), folders.all());
    }

    @Test
    public void theFilesInANewApkCanGoBackToo() throws IOException {
        app.start(true);
        app.answered(name(OLD), "ready");
        app = process(NEW);
        assertEquals(NEW, app.start(true).version());
        assertTrue(app.fail());
        assertEquals(OLD, app.start(false).version());
    }

    @Test
    public void withDamagedMemoryTheLastVersionThatWorkedStillRuns() throws IOException {
        oldWorksAndNewIsThere();
        app.start(true);
        app.answered(name(NEW), "ready");
        Files.write(new File(root, "memory").toPath(), new byte[] { 0, 1, 2 });
        app = process(OLD);
        assertEquals(NEW, app.start(true).version());
        assertFalse(app.isOnTrial());
    }

    @Test
    public void aFalseVersionOnTheScreenCannotTakeTheRepairAway() throws IOException {
        int stolen = 999_000_000;
        app.start(true);
        app.answered(name(OLD), "ready");
        download(stolen);
        app = process(OLD);
        assertEquals(stolen, app.start(true).version());
        app.answered(name(stolen), "ready");

        // While it is on the screen, the app key puts it right.
        folders.distrustFrom(REPAIR);
        folders.add(REPAIR, true, this::page);
        List<Folder> right = List.of(new Folder(REPAIR, false, false));
        assertEquals(right, folders.all());
        for (int time = 0; time < 3; time++) {
            app.resumed();
            app.answered(name(stolen), "ready");
            app.paused(1);
            app.answered(name(stolen), "none");
            assertEquals(right, folders.all());
        }
        assertEquals(REPAIR, app.next());
        assertEquals(REPAIR, process(OLD).start(true).version());
    }

    @Test
    public void aPageThatSaysItAtOddMomentsChangesOnlyTheVersionThatWeStarted() throws IOException {
        app.answered(name(OLD), "ready");
        assertEquals(List.of(), folders.all());
        oldWorksAndNewIsThere();
        List<Folder> before = folders.all();
        app.start(true);
        for (String other : new String[] { name(OLD), name(REPAIR), "", "x", "2.0.1.0" }) assertFalse(app.answered(other, "ready"));
        assertEquals(before, folders.all());
        assertTrue(app.fail());
        // The page that failed is still there for a moment.
        assertFalse(app.answered(name(NEW), "ready"));
        app.start(false);
        assertFalse(app.answered(name(NEW), "ready"));
        assertEquals(before, folders.all());
        assertEquals(1, folders.memory().failuresOf(NEW));
    }

    @Test
    public void oneTimeThatTheStorageDoesNotWorkSaysNothingAboutTheNextVersion() throws IOException {
        app.start(true);
        app.answered(name(OLD), "ready");
        app.answered(name(OLD), "no-storage");
        assertEquals(2, folders.memory().worth());
        // When it opens like that, it is broken.
        app = process(OLD);
        app.start(true);
        app.answered(name(OLD), "no-storage");
        assertEquals(0, folders.memory().worth());
        app.answered(name(OLD), "ready");
        assertEquals(2, folders.memory().worth());
        app.start(true);
        app.answered(name(OLD), "no-storage");
        assertEquals(0, folders.memory().worth());
    }

    @Test
    public void aRepairHasAllItsTime() throws IOException {
        oldWorksAndNewIsThere();
        app.start(true);
        app.resumed();
        app.paused(29_000);
        download(REPAIR);
        app = process(OLD);
        assertEquals(REPAIR, app.start(true).version());
        assertEquals(Runs.TIME, app.resumed());
    }

    @Test
    public void whatWasCutOffGoesAtTheStart() throws IOException {
        assertTrue(new File(root, "new-7/web").mkdirs());
        process(OLD);
        assertFalse(new File(root, "new-7").exists());
    }

    @Test
    public void whateverIsWrongTheAppOpensWithTheFilesInTheApk() {
        folders = new Folders(root) {
            @Override
            List<Folder> all() {
                throw new IllegalStateException();
            }

            @Override
            Memory memory() {
                throw new IllegalStateException();
            }

            @Override
            boolean remember(Memory memory) {
                throw new IllegalStateException();
            }
        };
        app = process(OLD);
        Choice.Run run = app.start(true);
        assertEquals(OLD, run.version());
        assertTrue(run.isApk());
        assertEquals(Runs.NEVER, app.resumed());
        assertFalse(app.answered(name(OLD), "ready"));
        app.searched(5);
        assertEquals(5, app.searched());
        assertEquals(0, app.next());
        assertFalse(app.fail());
        assertTrue(problems > 2);
    }

    @Test
    public void anUnreadableMemoryOrFolderStopsNothing() throws IOException {
        oldWorksAndNewIsThere();
        assertTrue(new File(root, "memory").setReadable(false));
        assertTrue(new File(root, "" + NEW).setExecutable(false));
        app = process(OLD);
        assertEquals(OLD, app.start(true).version());
        download(REPAIR);
        assertEquals(REPAIR, process(OLD).start(true).version());
        assertTrue(new File(root, "" + NEW).setExecutable(true));
    }
}
