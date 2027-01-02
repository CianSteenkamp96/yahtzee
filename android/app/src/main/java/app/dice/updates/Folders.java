package app.dice.updates;

import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardOpenOption.READ;
import static java.nio.file.StandardOpenOption.WRITE;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * The versions on this phone. Each has a folder with its number: its files are in `web`, `key` says who signed it, and `ready`
 * is there when it has worked. A folder gets its number in one step, when everything is in it and will still be there after the
 * phone lost its power.
 */
class Folders {

    interface Filling {
        void fill(File target) throws IOException;
    }

    /** Waits until a file, or the list of files in a folder, is really written. */
    interface Disk {
        void sync(File file) throws IOException;
    }

    private static final String NEW = "new-";
    private final File root;
    private final Disk disk;

    Folders(File root) {
        this(root, Folders::sync);
    }

    Folders(File root, Disk disk) {
        this.root = root;
        this.disk = disk;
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
        syncAll(fresh);
        File place = new File(root, String.valueOf(version));
        remove(place);
        Files.move(fresh.toPath(), place.toPath(), ATOMIC_MOVE);
        disk.sync(root);
    }

    void markReady(int version) throws IOException {
        write(new File(root, version + "/ready"), "");
        disk.sync(new File(root, String.valueOf(version)));
    }

    void removeBelow(int version) {
        for (Folder folder : all()) if (folder.version() < version) remove(new File(root, String.valueOf(folder.version())));
    }

    /** Takes their number away from this version and higher ones that came with a stolen update key. Their files go at the next start. */
    void distrustFrom(int version) throws IOException {
        for (Folder folder : all()) {
            if (folder.version() >= version && folder.isByUpdateKey()) write(new File(root, folder.version() + "/false"), "");
        }
    }

    /** Clears what was cut off, and every APK that is not waiting to be installed. Only when none of it can be in use. */
    void tidy(int installed) {
        open();
        int waiting = waitingApk(installed);
        for (File each : filesIn(root)) {
            boolean isOldApk = each.getName().endsWith(".apk") && !(waiting != 0 && each.equals(apkOf(waiting)));
            if (each.getName().startsWith(NEW) || new File(each, "false").exists() || isOldApk) remove(each);
        }
    }

    /** When something is wrong with the folder itself, nothing new could ever come in. */
    private void open() {
        if (!root.exists() || root.listFiles() != null) return;
        boolean isOpen = root.setReadable(true) & root.setWritable(true) & root.setExecutable(true) && root.listFiles() != null;
        if (!isOpen) root.renameTo(new File(root.getParentFile(), root.getName() + "-broken"));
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

    void removeApk(int version) {
        remove(apkOf(version));
    }

    /** The highest APK that was downloaded and is not installed yet, or 0. */
    int waitingApk(int installed) {
        int highest = 0;
        for (File each : filesIn(root)) {
            if (!each.getName().matches("app-\\d{1,9}\\.apk")) continue;
            highest = Math.max(highest, Integer.parseInt(each.getName().replaceAll("\\D", "")));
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

    private void syncAll(File file) throws IOException {
        for (File each : filesIn(file)) syncAll(each);
        disk.sync(file);
    }

    private static void sync(File file) throws IOException {
        boolean isFolder = file.isDirectory();
        try (FileChannel channel = FileChannel.open(file.toPath(), isFolder ? READ : WRITE)) {
            channel.force(true);
        } catch (IOException problem) {
            // Not every system can do this for a folder, and the files are what counts.
            if (!isFolder) throw problem;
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
