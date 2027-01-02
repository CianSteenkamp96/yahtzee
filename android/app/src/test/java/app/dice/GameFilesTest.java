package app.dice;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.TreeSet;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class GameFilesTest {

    @Rule
    public TemporaryFolder disk = new TemporaryFolder();

    private File root;
    private GameFiles files;

    @Before
    public void start() {
        root = new File(disk.getRoot(), "games");
        files = new GameFiles(root);
    }

    private void write(String file, String text) throws IOException {
        Files.write(new File(root, file).toPath(), text.getBytes(UTF_8));
    }

    private TreeSet<String> names() throws IOException {
        return new TreeSet<>(files.names());
    }

    @Test
    public void whatGoesInComesOutTheSame() throws Exception {
        assertEquals(List.of(), files.names());
        String text = "{ \"name\": \"Zo\u00eb \ud83c\udfb2\",  \"b\":1.0, \"a\":1e3 }\n";
        files.add("0a1b", text);
        files.add("id-2", "");
        files.sync();
        assertEquals(new TreeSet<>(List.of("0a1b", "id-2")), names());
        assertEquals(List.of("", text), files.read(List.of("id-2", "0a1b")));
    }

    @Test
    public void aGameThatIsThereIsNeverReplaced() throws Exception {
        files.add("a", "first");
        files.add("a", "second");
        assertEquals(List.of("first"), files.read(List.of("a")));
        assertArrayEquals(new String[] { "a.json" }, root.list());
    }

    @Test
    public void aWriteThatWasCutOffIsNoGameAndIsDoneAgain() throws Exception {
        assertTrue(root.mkdir());
        write("a.new", "hal");
        assertEquals(List.of(), files.names());
        files.add("a", "whole");
        assertEquals(List.of("whole"), files.read(List.of("a")));
        assertArrayEquals(new String[] { "a.json" }, root.list());
    }

    @Test
    public void aWriteThatFailsLeavesNothingAndTheOthersStay() throws Exception {
        files.add("a", "one");
        // Nothing can be written there.
        assertTrue(new File(root, "b.new").mkdir());
        assertThrows(IOException.class, () -> files.add("b", "two"));
        assertArrayEquals(new String[] { "a.json" }, root.list());
        files.add("b", "two");
        assertEquals(Arrays.asList("one", "two"), files.read(List.of("a", "b")));
    }

    @Test
    public void whatCannotBeReadDoesNotStopTheOthers() throws Exception {
        files.add("a", "one");
        files.add("z", "two");
        assertTrue(new File(root, "folder.json").mkdir());
        write("large.json", "x".repeat((int) GameFiles.LARGEST + 1));
        List<String> asked = List.of("a", "folder", "large", "gone", "../a", "z");
        assertEquals(Arrays.asList("one", null, null, null, null, "two"), files.read(asked));
        assertTrue(new File(root, "large.json").exists());
    }

    @Test
    public void whatItCouldNeverGiveBackIsNotTaken() throws Exception {
        // Two bytes each, so it is too large in the file and not as a text.
        String large = "\u00eb".repeat((int) GameFiles.LARGEST / 2 + 1);
        assertThrows(IOException.class, () -> files.add("a", large));
        assertFalse(root.exists());
        String largest = large.substring(1);
        files.add("a", largest);
        assertEquals(List.of(largest), files.read(List.of("a")));
    }

    @Test
    public void itStopsWhenItIsEnoughForOneTime() throws Exception {
        String large = "x".repeat((int) GameFiles.LARGEST);
        for (String name : List.of("a", "b", "c")) files.add(name, large);
        assertEquals(2, files.read(List.of("a", "b", "c")).size());
        assertEquals(1, files.read(List.of("c")).size());
    }

    @Test
    public void aNameNeverLeadsToAnotherPlace() throws Exception {
        for (String name : List.of("../a", "a/b", "", ".", "a.b", "a_b", "x".repeat(65))) {
            assertThrows(IOException.class, () -> files.add(name, "text"));
        }
        assertFalse(root.exists());
        assertEquals(0, disk.getRoot().list().length);
        files.add("a", "text");
        write("a b.json", "text");
        write("other.txt", "text");
        assertEquals(List.of("a"), files.names());
    }

    @Test
    public void aFolderThatCannotBeReadIsNotTheSameAsNoGames() throws Exception {
        Files.write(root.toPath(), new byte[0]);
        assertThrows(IOException.class, () -> files.names());
        assertThrows(IOException.class, () -> files.add("a", "text"));
    }
}
