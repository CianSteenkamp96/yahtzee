package app.dice.updates;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.security.KeyPair;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** What the app takes from our site, and what it leaves there. */
public class SearchTest {

    private static final String ID = "one.two.test";
    private static final int SIDE = 2;
    private static final int ANDROID = 30;

    @Rule
    public TemporaryFolder disk = new TemporaryFolder();

    private final Map<String, byte[]> site = new HashMap<>();
    private final byte[] app = "an app".getBytes(UTF_8);
    private byte[] web;
    private File root;
    private int installed = 2_000_000;
    private int ownSide = SIDE;
    private Folders folders;
    private long room = Long.MAX_VALUE;
    private boolean isOurApk = true;

    @Before
    public void open() throws IOException {
        root = new File(disk.getRoot(), "versions");
        folders = new Folders(root);
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("index.html"));
            zip.write("page".getBytes(UTF_8));
        }
        web = bytes.toByteArray();
    }

    private static String item(String name, byte[] bytes) throws Exception {
        return name + " " + bytes.length + " " + HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    private void publish(KeyPair key, String version, int side, int android) throws Exception {
        publish(key, version, side, android, "");
    }

    private void publish(KeyPair key, String version, int side, int android, String more) throws Exception {
        String lines = "app=%s\nversion=%s\nside=%d\nandroid=%d\nweb=%s\napk=%s\n" + more;
        site.put("latest", Keys.signed(key, lines.formatted(ID, version, side, android, item("web.zip", web), item("app.apk", app))));
        site.put("web.zip", web);
        site.put("app.apk", app);
    }

    private boolean search() throws IOException {
        return searchOn(name -> {
            if (!site.containsKey(name)) throw new FileNotFoundException(name);
            return new ByteArrayInputStream(site.get(name));
        });
    }

    private boolean searchOn(Search.Site open) throws IOException {
        Search.Phone phone = new Search.Phone(ID, installed, ownSide, ANDROID, () -> room, (file, version) -> {
            if (!isOurApk) throw new Refused("Not ours");
        });
        return new Search(folders, open, phone, Keys.UPDATE.getPublic(), List.of(Keys.APP.getPublic())).search();
    }

    private List<Integer> versions() {
        return folders.all().stream().map(Folder::version).toList();
    }

    /** Nothing came in, and nothing was left behind. */
    private void assertNothingCame() {
        assertEquals(List.of(), versions());
        assertEquals(0, folders.waitingApk(installed));
        String[] left = root.list();
        assertTrue(Arrays.toString(left), left == null || left.length == 0);
    }

    @Test
    public void theWebFilesAreTakenWhenThisAndroidSideCanCarryThem() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE, 99);
        assertTrue(search());
        assertEquals(List.of(new Folder(2_000_001, false, true)), folders.all());
        assertEquals(0, folders.waitingApk(installed));
        assertFalse(search());
    }

    @Test
    public void otherwiseTheApkIsTaken() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE + 1, ANDROID);
        assertTrue(search());
        assertEquals(List.of(), versions());
        assertEquals(2_000_001, folders.waitingApk(installed));
        assertEquals("an app", new String(Files.readAllBytes(folders.apkOf(2_000_001).toPath()), UTF_8));
        // It is there, so it is not taken twice.
        site.remove("app.apk");
        assertFalse(search());
        // Once it is installed the file goes.
        assertEquals(0, folders.waitingApk(2_000_001));
        folders.tidy(2_000_001);
        assertFalse(folders.apkOf(2_000_001).exists());
    }

    @Test
    public void theSameOrAnOlderVersionIsLeftThere() throws Exception {
        for (String version : new String[] { "2.0.0", "1.9.9" }) {
            publish(Keys.UPDATE, version, SIDE, ANDROID);
            assertFalse(search());
            publish(Keys.APP, version, SIDE, ANDROID);
            assertFalse(search());
        }
        assertNothingCame();
    }

    @Test
    public void whatIsNotOursIsRefused() throws Exception {
        publish(Keys.pair("EC"), "2.0.1", SIDE, ANDROID);
        assertThrows(Refused.class, this::search);
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        site.get("web.zip")[3] ^= 1;
        assertThrows(Refused.class, this::search);
        publish(Keys.UPDATE, "2.0.1", SIDE + 1, ANDROID);
        isOurApk = false;
        assertThrows(Refused.class, this::search);
        assertNothingCame();
    }

    @Test
    public void aDownloadThatIsCutOffDoesNoHarm() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        for (String name : new String[] { "web.zip", "latest" }) {
            byte[] whole = site.get(name);
            site.put(name, Arrays.copyOf(whole, whole.length / 2));
            assertThrows(IOException.class, this::search);
            assertNothingCame();
            site.remove(name);
            assertThrows(IOException.class, this::search);
            assertNothingCame();
            site.put(name, whole);
        }
        assertTrue(search());
    }

    @Test
    public void aFullPhoneTakesNothing() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        room = 50_000_000;
        assertThrows(Search.NoRoom.class, this::search);
        assertNothingCame();
        room = 50_000_000 + 3 * web.length - 1;
        assertThrows(Search.NoRoom.class, this::search);
        room++;
        assertTrue(search());
    }

    @Test
    public void anAndroidThatIsTooOldKeepsWhatItHas() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE + 1, ANDROID + 1);
        assertThrows(Search.TooOld.class, this::search);
        assertNothingCame();
    }

    @Test
    public void theVersionThatWorksStaysWhenANewOneComesIn() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        search();
        folders.markReady(2_000_001);
        publish(Keys.UPDATE, "2.0.2", SIDE, ANDROID);
        assertTrue(search());
        assertEquals(List.of(new Folder(2_000_001, true, true), new Folder(2_000_002, false, true)), folders.all());
        // Nor does one go that cannot come in.
        publish(Keys.UPDATE, "2.0.3", SIDE, ANDROID);
        site.get("web.zip")[3] ^= 1;
        assertThrows(Refused.class, this::search);
        assertEquals(2, folders.all().size());
    }

    @Test
    public void aListWithoutAnEndIsNotRead() {
        long[] given = { 0 };
        Search.Site endless = name -> new InputStream() {
            @Override
            public int read() {
                if (++given[0] > 100_000) throw new AssertionError("It goes on");
                return 'a';
            }
        };
        assertThrows(Refused.class, () -> searchOn(endless));
    }

    @Test
    public void anOldListOfTheAppKeyBringsNothingBack() throws Exception {
        publish(Keys.UPDATE, "2.0.7", SIDE, ANDROID);
        assertTrue(search());
        folders.markReady(2_000_007);
        List<Folder> before = folders.all();
        // The same version signed by the other key is not new either.
        for (String version : new String[] { "2.0.5", "2.0.7" }) {
            for (int side : new int[] { SIDE, SIDE + 1 }) {
                publish(Keys.APP, version, side, ANDROID);
                assertFalse(search());
                assertEquals(before, folders.all());
                assertEquals(0, folders.waitingApk(installed));
            }
        }
    }

    @Test
    public void aResetTakesAwayWhatCameWithTheStolenKey() throws Exception {
        publish(Keys.UPDATE, "999.0.0", SIDE, ANDROID);
        assertTrue(search());
        folders.markReady(999_000_000);
        publish(Keys.APP, "2.0.1", SIDE + 1, ANDROID);
        assertFalse(search());

        publish(Keys.APP, "2.0.1", SIDE + 1, ANDROID, "reset=yes\n");
        byte[] reset = site.get("latest");
        byte[] good = site.remove("app.apk");
        // Also when the APK does not come in yet.
        assertThrows(IOException.class, this::search);
        assertEquals(List.of(), versions());
        site.put("app.apk", good);
        assertTrue(search());
        assertEquals(2_000_001, folders.waitingApk(installed));
        // If it did not work the first time, it does it again.
        folders.add(999_000_000, false, target -> Files.write(new File(target, "index.html").toPath(), new byte[1]));
        assertFalse(search());
        assertEquals(List.of(), versions());

        // That APK is installed, and its web files came after it. Someone sends the old list again.
        installed = 2_000_001;
        ownSide = SIDE + 1;
        publish(Keys.UPDATE, "2.0.5", SIDE + 1, ANDROID);
        assertTrue(search());
        folders.markReady(2_000_005);
        site.put("latest", reset);
        assertFalse(search());
        assertEquals(List.of(new Folder(2_000_005, true, true)), folders.all());
    }

    @Test
    public void aResetWithoutANewAndroidSideIsRefused() throws Exception {
        publish(Keys.UPDATE, "2.0.7", SIDE, ANDROID);
        assertTrue(search());
        for (int side : new int[] { SIDE, SIDE - 1 }) {
            publish(Keys.APP, "2.0.5", side, ANDROID, "reset=yes\n");
            assertThrows(Refused.class, this::search);
        }
        publish(Keys.UPDATE, "2.0.5", SIDE + 1, ANDROID, "reset=yes\n");
        assertThrows(Refused.class, this::search);
        assertEquals(List.of(2_000_007), versions());
    }

    @Test
    public void itSearchesAgainAfterSixHoursAndWhenTheClockWasWrong() {
        long now = 1_800_000_000_000L;
        long hour = 3_600_000;
        assertTrue(Search.isTime(0, now));
        assertFalse(Search.isTime(now - 5 * hour, now));
        assertTrue(Search.isTime(now - 6 * hour, now));
        assertTrue(Search.isTime(now + hour, now));
    }
}
