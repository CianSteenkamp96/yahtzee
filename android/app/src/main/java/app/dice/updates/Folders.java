package app.dice.updates;

import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * The versions on this phone. Each has a folder with its number: its files are in `web`, `key` says who signed it, and `ready`
 * is there when it has worked. A folder gets its number in one step, when everything is in it.
 */
final class Folders {

    interface Filling {
        void fill(File target) throws IOException;
    }

    private static final String NEW = "new-";
    private final File root;

    Folders(File root) {
        this.root = root;
    }

    List<Folder> all() {
        List<Folder> found = new ArrayList<>();
        for (File each : filesIn(root)) {
            // No zero in front, so that each number has one name.
            if (!each.getName().matches("[1-9]\\d{0,8}") || !new File(each, "web/index.html").isFile()) continue;
            if (new File(each, "false").exists()) continue;
            boolean isByUpdateKey = "update".equals(textOf(new File(each, "key")));
            found.add(new Folder(Integer.parseInt(each.getName()), new File(each, "ready").exists(), isByUpdateKey));
        }
        found.sort(Comparator.comparingInt(Folder::version));
        return found;
    }

    File pageOf(int version) {
        return new File(root, version + "/web");
    }

    void add(int version, boolean isByAppKey, Filling filling) throws IOException {
        File fresh = new File(root, NEW + version);
        remove(fresh);
        File web = new File(fresh, "web");
        if (!web.mkdirs()) throw new IOException("No room for a folder");
        filling.fill(web);
        if (!new File(web, "index.html").isFile()) throw new Refused("No page in it");
        write(new File(fresh, "key"), isByAppKey ? "app" : "update");
        File place = new File(root, String.valueOf(version));
        remove(place);
        Files.move(fresh.toPath(), place.toPath(), ATOMIC_MOVE);
    }

    void markReady(int version) throws IOException {
        write(new File(root, version + "/ready"), "");
    }

    void removeBelow(int version) {
        for (Folder folder : all()) if (folder.version() < version) remove(new File(root, String.valueOf(folder.version())));
    }

    /** Takes away the number of versions that came with a stolen update key. Their files go at the next start. */
    void distrustAbove(int version) throws IOException {
        for (Folder folder : all()) {
            if (folder.version() > version && folder.isByUpdateKey()) write(new File(root, folder.version() + "/false"), "");
        }
    }

    /** Clears what was cut off. Only when none of it can be in use. */
    void tidy() {
        for (File each : filesIn(root)) {
            if (each.getName().startsWith(NEW) || new File(each, "false").exists()) remove(each);
        }
    }

    /** Where to put a file that is not complete yet. */
    File forDownload() throws IOException {
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException("No room for a folder");
        return new File(root, NEW + "download");
    }

    /** A place for an APK, next to the versions. */
    File apkOf(int version) {
        return new File(root, "app-" + version + ".apk");
    }

    void addApk(int version, File file) throws IOException {
        Files.move(file.toPath(), apkOf(version).toPath(), ATOMIC_MOVE);
    }

    /** The highest APK that was downloaded and is not installed yet, or 0. Lower ones go. */
    int waitingApk(int installed) {
        int highest = 0;
        for (File each : filesIn(root)) {
            if (!each.getName().matches("app-\\d{1,9}\\.apk")) continue;
            highest = Math.max(highest, Integer.parseInt(each.getName().replaceAll("\\D", "")));
        }
        for (File each : filesIn(root)) {
            boolean isOld = each.getName().endsWith(".apk") && !(highest > installed && each.equals(apkOf(highest)));
            if (isOld) remove(each);
        }
        return highest > installed ? highest : 0;
    }

    Memory memory() {
        return Memory.read(textOf(new File(root, "memory")));
    }

    /** `false` if it could not be written. Then the old one is still there. */
    boolean remember(Memory memory) {
        File fresh = new File(root, NEW + "memory");
        try {
            if (!root.isDirectory() && !root.mkdirs()) return false;
            write(fresh, memory.write());
            Files.move(fresh.toPath(), new File(root, "memory").toPath(), ATOMIC_MOVE);
            return true;
        } catch (IOException problem) {
            return false;
        }
    }

    private static File[] filesIn(File folder) {
        File[] files = folder.listFiles();
        return files == null ? new File[0] : files;
    }

    private static String textOf(File file) {
        try {
            return new String(Files.readAllBytes(file.toPath()), UTF_8);
        } catch (IOException problem) {
            return "";
        }
    }

    private static void write(File file, String text) throws IOException {
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(text.getBytes(UTF_8));
            out.getFD().sync();
        }
    }

    /** First takes its number away, so half a folder is never a version. */
    private void remove(File file) {
        File gone = file;
        if (file.isDirectory() && !file.getName().startsWith(NEW)) {
            gone = new File(root, NEW + "gone-" + file.getName());
            if (!file.renameTo(gone)) gone = file;
        }
        empty(gone);
    }

    private static void empty(File file) {
        for (File each : filesIn(file)) empty(each);
        file.delete();
    }
}
