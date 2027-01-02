package app.dice.updates;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class FoldersTest {

    @Rule
    public TemporaryFolder disk = new TemporaryFolder();

    private Folders folders;

    @Before
    public void start() {
        folders = new Folders(new File(disk.getRoot(), "versions"));
    }

    private static InputStream zip(Map<String, String> files) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            for (Map.Entry<String, String> file : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(file.getKey()));
                zip.write(file.getValue().getBytes(UTF_8));
            }
        }
        return new ByteArrayInputStream(bytes.toByteArray());
    }

    private void add(int version, boolean isByAppKey) throws Exception {
        folders.add(version, isByAppKey, target -> Unpack.zip(zip(Map.of("index.html", "page " + version)), target));
    }

    private static String textOf(File file) throws IOException {
        return new String(Files.readAllBytes(file.toPath()), UTF_8);
    }

    @Test
    public void aVersionIsThereWithItsFilesAndItsKey() throws Exception {
        assertEquals(List.of(), folders.all());
        add(6, false);
        add(7, true);
        assertEquals(List.of(new Folder(6, false, true), new Folder(7, false, false)), folders.all());
        assertEquals("page 6", textOf(new File(folders.pageOf(6), "index.html")));
        folders.markReady(6);
        assertEquals(new Folder(6, true, true), folders.all().get(0));
    }

    @Test
    public void halfAVersionIsNeverThere() throws Exception {
        assertThrows(IOException.class, () -> folders.add(6, false, target -> {
            Files.write(new File(target, "index.html").toPath(), new byte[1]);
            throw new IOException("Cut off");
        }));
        // Without its page it is no version.
        assertThrows(Refused.class, () -> folders.add(6, false, target -> {}));
        assertEquals(List.of(), folders.all());
        folders.tidy(5);
        assertEquals(0, new File(disk.getRoot(), "versions").list().length);
    }

    @Test
    public void aFolderWithoutOrWithAWrongKeyFileKeepsItsNumber() throws Exception {
        add(6, false);
        add(7, false);
        File root = new File(disk.getRoot(), "versions");
        assertTrue(new File(root, "6/key").delete());
        Files.write(new File(root, "7/key").toPath(), "nonsense".getBytes(UTF_8));
        assertEquals(List.of(new Folder(6, false, false), new Folder(7, false, false)), folders.all());
    }

    @Test
    public void olderVersionsGoOnlyWhenTheyAreTold() throws Exception {
        add(5, false);
        add(6, false);
        add(7, false);
        folders.markReady(6);
        folders.removeBelow(6);
        assertEquals(List.of(new Folder(6, true, true), new Folder(7, false, true)), folders.all());
    }

    @Test
    public void falseVersionsOfAStolenKeyAreGoneAtTheNextStart() throws Exception {
        add(6, false);
        add(999, false);
        add(998, false);
        add(1000, true);
        folders.distrustFrom(999);
        // Its files stay until then, because it can be on the screen.
        assertTrue(new File(folders.pageOf(999), "index.html").exists());
        assertEquals(List.of(new Folder(6, false, true), new Folder(998, false, true), new Folder(1000, false, false)), folders.all());
        folders.tidy(5);
        assertFalse(folders.pageOf(999).exists());
    }

    @Test
    public void everythingIsWrittenBeforeAVersionHasItsNumberOrItsMark() throws Exception {
        File root = new File(disk.getRoot(), "versions");
        List<String> written = new ArrayList<>();
        folders = new Folders(root, file -> written.add(root.toPath().relativize(file.toPath()).toString()));
        folders.add(6, false, target -> Unpack.zip(zip(new TreeMap<>(Map.of("index.html", "page", "assets/a.js", "code"))), target));
        List<String> inside = List.of("new-6/web/assets/a.js", "new-6/web/assets", "new-6/web/index.html", "new-6/web", "new-6/key", "new-6");
        assertEquals(new TreeSet<>(inside), new TreeSet<>(written.subList(0, inside.size())));
        assertEquals(List.of(""), written.subList(inside.size(), written.size()));
        folders.markReady(6);
        assertEquals("6", written.get(written.size() - 1));

        folders = new Folders(root, file -> {
            throw new IOException("Full");
        });
        assertThrows(IOException.class, () -> add(7, false));
        assertEquals(List.of(6), folders.all().stream().map(Folder::version).toList());
    }

    @Test
    public void askingForTheApkTakesNothingAway() throws Exception {
        File root = new File(disk.getRoot(), "versions");
        for (int version : new int[] { 7, 9, 8 }) {
            Files.write(folders.forDownload().toPath(), new byte[1]);
            folders.addApk(version, folders.forDownload());
        }
        assertEquals(9, folders.waitingApk(5));
        assertEquals(0, folders.waitingApk(9));
        assertEquals(3, root.list().length);
        // That is for the next start.
        folders.tidy(5);
        assertEquals(List.of("app-9.apk"), List.of(root.list()));
        folders.tidy(9);
        assertEquals(0, root.list().length);
    }

    @Test
    public void aFolderThatCannotBeOpenedIsOpenedOrReplaced() throws Exception {
        add(6, false);
        File root = new File(disk.getRoot(), "versions");
        assertTrue(root.setExecutable(false) && root.setWritable(false) && root.setReadable(false));
        assertEquals(List.of(), folders.all());
        folders.tidy(5);
        assertEquals(1, folders.all().size());

        folders = new Folders(new File(disk.getRoot(), "others"));
        assertTrue(new File(disk.getRoot(), "others").createNewFile());
        folders.tidy(5);
        add(6, false);
        assertEquals(1, folders.all().size());
    }

    @Test
    public void strangeThingsInTheFolderAreNoVersions() throws Exception {
        add(6, false);
        File root = new File(disk.getRoot(), "versions");
        for (String name : new String[] { "abc", "007", "-3", "99999999999" }) assertTrue(new File(root, name + "/web").mkdirs());
        assertTrue(new File(root, "8").createNewFile());
        assertEquals(1, folders.all().size());
    }

    @Test
    public void theMemoryIsWrittenInOnePiece() throws Exception {
        assertEquals(Memory.EMPTY, folders.memory());
        Memory memory = Memory.EMPTY.withFailures(Map.of(6, 1));
        assertTrue(folders.remember(memory));
        assertEquals(memory, folders.memory());
        File root = new File(disk.getRoot(), "versions");
        assertTrue(new File(root, "memory").delete() && new File(root, "memory").mkdir());
        assertTrue(new File(root, "memory/in the way").createNewFile());
        assertFalse(folders.remember(memory));
        assertEquals(Memory.EMPTY, folders.memory());
    }

    @Test
    public void nothingIsUnpackedOutsideTheFolder() throws Exception {
        for (String name : new String[] { "../out", "a/../../out", "/out", "a\\..\\out", "..", "" }) {
            Map<String, String> files = new TreeMap<>(Map.of("index.html", "page", name, "x"));
            assertThrows(name, Refused.class, () -> folders.add(6, false, target -> Unpack.zip(zip(files), target)));
        }
        assertEquals(1, disk.getRoot().list().length);
        assertEquals(List.of(), folders.all());
    }

    @Test
    public void tooManyOrTooBigFilesAreRefused() throws Exception {
        Map<String, String> many = new TreeMap<>();
        for (int index = 0; index <= Unpack.MOST_FILES; index++) many.put("file" + index, "");
        assertThrows(Refused.class, () -> Unpack.zip(zip(many), disk.newFolder()));
        String big = "x".repeat(1 << 20);
        Map<String, String> heavy = new TreeMap<>();
        for (int index = 0; index <= Unpack.MOST_BYTES >> 20; index++) heavy.put("file" + index, big);
        assertThrows(Refused.class, () -> Unpack.zip(zip(heavy), disk.newFolder()));
    }

    @Test
    public void onlyTheAnnouncedBytesAreTaken() throws Exception {
        byte[] good = "hello".getBytes(UTF_8);
        String hash = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
        assertEquals("hello", taken(good, new Latest.Item("a", 5, hash)));
        assertThrows(Refused.class, () -> taken("hellO".getBytes(UTF_8), new Latest.Item("a", 5, hash)));
        assertThrows(Refused.class, () -> taken("hello and more".getBytes(UTF_8), new Latest.Item("a", 5, hash)));
        // It stops there, and does not wait for the end.
        ByteArrayOutputStream taken = new ByteArrayOutputStream();
        InputStream endless = new InputStream() {
            @Override
            public int read() {
                if (taken.size() > 5) throw new AssertionError("It goes on");
                return 'h';
            }
        };
        assertThrows(Refused.class, () -> Unpack.copy(endless, taken, new Latest.Item("a", 5, hash)));
        // Cut off: that is the connection, and no reason to distrust anyone.
        IOException cut = assertThrows(IOException.class, () -> taken("hel".getBytes(UTF_8), new Latest.Item("a", 5, hash)));
        assertFalse(cut instanceof Refused);
    }

    private static String taken(byte[] bytes, Latest.Item item) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Unpack.copy(new ByteArrayInputStream(bytes), out, item);
        return out.toString(UTF_8);
    }
}
