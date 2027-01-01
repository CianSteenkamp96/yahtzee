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
    private static final int APK = 2_000_000;
    private static final int SIDE = 2;
    private static final int ANDROID = 30;

    @Rule
    public TemporaryFolder disk = new TemporaryFolder();

    private final Map<String, byte[]> site = new HashMap<>();
    private final byte[] app = "an app".getBytes(UTF_8);
    private byte[] web;
    private File root;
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
        String lines = "app=%s\nversion=%s\nside=%d\nandroid=%d\nweb=%s\napk=%s\n";
        site.put("latest", Keys.signed(key, lines.formatted(ID, version, side, android, item("web.zip", web), item("app.apk", app))));
        site.put("web.zip", web);
        site.put("app.apk", app);
    }

    private boolean look() throws IOException {
        Search.Site open = name -> {
            if (!site.containsKey(name)) throw new FileNotFoundException(name);
            return new ByteArrayInputStream(site.get(name));
        };
        Search.Phone phone = new Search.Phone(ID, APK, SIDE, ANDROID, () -> room, (file, version) -> {
            if (!isOurApk) throw new Refused("Not ours");
        });
        return new Search(folders, open, phone, Keys.UPDATE.getPublic(), List.of(Keys.APP.getPublic())).look();
    }

    private List<Integer> versions() {
        return folders.all().stream().map(Folder::version).toList();
    }

    /** Nothing came in, and nothing was left behind. */
    private void assertNothingCame() {
        assertEquals(List.of(), versions());
        assertEquals(0, folders.waitingApk(APK));
        String[] left = root.list();
        assertTrue(Arrays.toString(left), left == null || left.length == 0);
    }

    @Test
    public void theWebFilesAreTakenWhenThisAndroidSideCanCarryThem() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE, 99);
        assertTrue(look());
        assertEquals(List.of(new Folder(2_000_001, false, true)), folders.all());
        assertEquals(0, folders.waitingApk(APK));
        assertFalse(look());
    }

    @Test
    public void otherwiseTheApkIsTaken() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE + 1, ANDROID);
        assertTrue(look());
        assertEquals(List.of(), versions());
        assertEquals(2_000_001, folders.waitingApk(APK));
        assertEquals("an app", new String(Files.readAllBytes(folders.apkOf(2_000_001).toPath()), UTF_8));
        // It is there, so it is not taken twice.
        site.remove("app.apk");
        assertFalse(look());
        // Once it is installed the file goes.
        assertEquals(0, folders.waitingApk(2_000_001));
        assertFalse(folders.apkOf(2_000_001).exists());
    }

    @Test
    public void theSameOrAnOlderVersionIsLeftThere() throws Exception {
        for (String version : new String[] { "2.0.0", "1.9.9" }) {
            publish(Keys.UPDATE, version, SIDE, ANDROID);
            assertFalse(look());
            publish(Keys.APP, version, SIDE, ANDROID);
            assertFalse(look());
        }
        assertNothingCame();
    }

    @Test
    public void whatIsNotOursIsRefused() throws Exception {
        publish(Keys.pair("EC"), "2.0.1", SIDE, ANDROID);
        assertThrows(Refused.class, this::look);
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        site.get("web.zip")[3] ^= 1;
        assertThrows(Refused.class, this::look);
        publish(Keys.UPDATE, "2.0.1", SIDE + 1, ANDROID);
        isOurApk = false;
        assertThrows(Refused.class, this::look);
        assertNothingCame();
    }

    @Test
    public void aDownloadThatIsCutOffDoesNoHarm() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        for (String name : new String[] { "web.zip", "latest" }) {
            byte[] whole = site.get(name);
            site.put(name, Arrays.copyOf(whole, whole.length / 2));
            assertThrows(IOException.class, this::look);
            assertNothingCame();
            site.remove(name);
            assertThrows(IOException.class, this::look);
            assertNothingCame();
            site.put(name, whole);
        }
        assertTrue(look());
    }

    @Test
    public void aFullPhoneTakesNothing() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        room = 50_000_000;
        assertThrows(Search.NoRoom.class, this::look);
        assertNothingCame();
        room = 51_000_000;
        assertTrue(look());
    }

    @Test
    public void anAndroidThatIsTooOldKeepsWhatItHas() throws Exception {
        publish(Keys.UPDATE, "2.0.1", SIDE + 1, ANDROID + 1);
        assertThrows(Search.TooOld.class, this::look);
        assertNothingCame();
    }

    @Test
    public void afterAStolenUpdateKeyTheAppKeyPutsItRight() throws Exception {
        publish(Keys.UPDATE, "999.0.0", SIDE, ANDROID);
        assertTrue(look());
        folders.markReady(999_000_000);
        publish(Keys.UPDATE, "2.0.1", SIDE, ANDROID);
        assertFalse(look());
        publish(Keys.APP, "2.0.1", SIDE, ANDROID);
        assertTrue(look());
        assertEquals(List.of(2_000_001), versions());
    }

    @Test
    public void itLooksAgainAfterSixHoursAndWhenTheClockWasWrong() {
        long now = 1_800_000_000_000L;
        long hour = 3_600_000;
        assertTrue(Search.isTime(0, now));
        assertFalse(Search.isTime(now - 5 * hour, now));
        assertTrue(Search.isTime(now - 6 * hour, now));
        assertTrue(Search.isTime(now + hour, now));
    }
}
