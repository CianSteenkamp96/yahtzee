package app.dice.updates;

import java.io.EOFException;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Takes files from outside, and never more than was announced. */
final class Unpack {

    static final int MOST_FILES = 200;
    static final int MOST_BYTES = 20 << 20;

    private Unpack() {}

    /** Copies a file with the size and the hash that were signed. */
    static void copy(InputStream in, OutputStream out, Latest.Item item) throws IOException {
        MessageDigest digest = sha256();
        byte[] buffer = new byte[16384];
        long size = 0;
        for (int count; (count = in.read(buffer)) > 0; ) {
            size += count;
            if (size > item.size()) throw new Refused("More than was announced");
            digest.update(buffer, 0, count);
            out.write(buffer, 0, count);
        }
        if (size < item.size()) throw new EOFException("Cut off");
        StringBuilder hash = new StringBuilder();
        for (byte part : digest.digest()) hash.append(String.format("%02x", part));
        if (!hash.toString().equals(item.hash())) throw new Refused("Another hash than was announced");
    }

    static void zip(InputStream in, File target) throws IOException {
        String inside = target.getCanonicalPath() + File.separator;
        byte[] buffer = new byte[16384];
        int files = 0;
        int size = 0;
        try (ZipInputStream zip = new ZipInputStream(in)) {
            for (ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
                if (++files > MOST_FILES) throw new Refused("Too many files");
                File file = new File(target, entry.getName());
                boolean isStrange = entry.getName().contains("\\") || entry.getName().startsWith("/");
                if (isStrange || !file.getCanonicalPath().startsWith(inside)) throw new Refused("A file in a strange place");
                if (entry.isDirectory()) continue;
                File folder = file.getParentFile();
                if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("No room for a folder");
                try (FileOutputStream out = new FileOutputStream(file)) {
                    for (int count; (count = zip.read(buffer)) > 0; ) {
                        size += count;
                        if (size > MOST_BYTES) throw new Refused("Too big");
                        out.write(buffer, 0, count);
                    }
                    out.getFD().sync();
                }
            }
        }
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException problem) {
            throw new AssertionError(problem);
        }
    }
}
