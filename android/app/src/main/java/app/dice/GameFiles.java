package app.dice;

import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardOpenOption.READ;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * Finished games, each as a file with the name of its `id`. It does not know what is in them. It never replaces or removes a
 * game, so nothing here can lose one. See decision 0017.
 */
final class GameFiles {

    private static final String GAME = ".json";
    private static final String NEW = ".new";
    /** A game is about 3 KB. Something this large is not one, and could fill the memory. */
    static final long LARGEST = 1_000_000;
    /** What goes to the page at once. It asks for the rest after it. */
    static final long LARGEST_TOTAL = 2_000_000;
    /** For the whole app: while Android makes a new screen there can be two pages. */
    private static final Object LOCK = new Object();

    private final File root;

    GameFiles(File root) {
        this.root = root;
    }

    /** Fails when the folder is there and cannot be read. That is something else than no games. */
    List<String> names() throws IOException {
        List<String> names = new ArrayList<>();
        if (!root.exists()) return names;
        String[] files = root.list();
        if (files == null) throw new IOException("Cannot read the folder with games");
        for (String file : files) {
            String name = file.endsWith(GAME) ? file.substring(0, file.length() - GAME.length()) : "";
            if (isName(name)) names.add(name);
        }
        return names;
    }

    /** In the same order, with `null` for what cannot be read. Stops early when it is enough for one time, but never before the first. */
    List<String> read(List<String> names) {
        List<String> texts = new ArrayList<>();
        long total = 0;
        for (String name : names) {
            File file = isName(name) ? fileOf(name) : null;
            boolean isGood = file != null && file.isFile() && file.length() <= LARGEST;
            if (isGood) total += file.length();
            if (isGood && total > LARGEST_TOTAL) break;
            texts.add(isGood ? textOf(file) : null);
        }
        return texts;
    }

    private static String textOf(File file) {
        try {
            return new String(Files.readAllBytes(file.toPath()), UTF_8);
        } catch (IOException | RuntimeException | OutOfMemoryError problem) {
            return null;
        }
    }

    /** It is there as a whole or not at all. Call {@link #sync} after the last one. */
    void add(String name, String text) throws IOException {
        if (!isName(name)) throw new IOException("Not a name for a game");
        byte[] bytes = text.getBytes(UTF_8);
        // It could never be read again.
        if (bytes.length > LARGEST) throw new IOException("Too large for a game");
        synchronized (LOCK) {
            // Moving would replace it.
            if (fileOf(name).exists()) return;
            if (!root.isDirectory()) {
                if (!root.mkdirs()) throw new IOException("No room for a folder");
                sync(root.getParentFile());
            }
            File fresh = new File(root, name + NEW);
            try {
                try (FileOutputStream out = new FileOutputStream(fresh)) {
                    out.write(bytes);
                    out.getFD().sync();
                }
                Files.move(fresh.toPath(), fileOf(name).toPath(), ATOMIC_MOVE);
            } finally {
                // After a failure it would only take room. Otherwise it is not there any more.
                fresh.delete();
            }
        }
    }

    /** Waits until the names are really written too. */
    void sync() {
        sync(root);
    }

    private static void sync(File folder) {
        try (FileChannel channel = FileChannel.open(folder.toPath(), READ)) {
            channel.force(true);
        } catch (IOException problem) {
            // Not every system can do this for a folder, and the files are what counts.
        }
    }

    private File fileOf(String name) {
        return new File(root, name + GAME);
    }

    /** The same rule is in `second-copy.ts`. So a name can never lead to another folder. */
    private static boolean isName(String name) {
        return name.matches("[0-9A-Za-z-]{1,64}");
    }
}
