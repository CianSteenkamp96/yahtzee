package app.dice.updates;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.PublicKey;
import java.util.List;
import java.util.function.LongSupplier;

/** Searches for a higher version, and puts it with the others. It starts nothing. */
final class Search {

    /** Gives a file of our site, or fails. */
    interface Site {
        InputStream open(String name) throws IOException;
    }

    /** Looks at an APK before Android does. */
    interface ApkCheck {
        void check(File apk, int version) throws IOException;
    }

    /** What this phone has. `side` is the number of its Android side, see `android/side.json`. */
    record Phone(String id, int apk, int side, int android, LongSupplier room, ApkCheck apkCheck) {}

    static class NoRoom extends IOException {}

    static class TooOld extends IOException {}

    private static final long SIX_HOURS = 6 * 60 * 60_000;
    /** For Android and for the games. A phone that is quite full begins to delete things. */
    private static final long SPARE_ROOM = 50_000_000;

    private final Folders folders;
    private final Site site;
    private final Phone phone;
    private final PublicKey updateKey;
    private final List<PublicKey> appKeys;

    Search(Folders folders, Site site, Phone phone, PublicKey updateKey, List<PublicKey> appKeys) {
        this.folders = folders;
        this.site = site;
        this.phone = phone;
        this.updateKey = updateKey;
        this.appKeys = appKeys;
    }

    /** If it has to search by itself. A last time in the future comes from a wrong clock. */
    static boolean isTime(long searched, long now) {
        return searched > now || now - searched >= SIX_HOURS;
    }

    /** `true` if something new came in. */
    boolean search() throws IOException {
        Latest latest = Latest.read(list(), phone.id(), updateKey, appKeys);
        // Also a reset that was installed already. Anyone can send an old list again.
        if (latest.version() <= phone.apk()) return false;
        boolean isWeb = phone.side() >= latest.side();
        if (latest.isReset()) {
            // Without an APK the stolen key would stay, and nothing would stop this list from being sent again.
            if (isWeb) throw new Refused("A reset without an APK");
            folders.distrustFrom(latest.version());
        }
        boolean isNew = Choice.isNew(latest.version(), phone.apk(), folders.all());
        if (!isNew || folders.waitingApk(phone.apk()) >= latest.version()) return false;

        if (!isWeb && phone.android() < latest.android()) throw new TooOld();
        Latest.Item item = isWeb ? latest.web() : latest.apk();
        // The file, what comes out of it, and as much again.
        if (phone.room().getAsLong() < 3 * item.size() + SPARE_ROOM) throw new NoRoom();

        File file = folders.forDownload();
        try {
            try (InputStream in = site.open(item.name()); FileOutputStream out = new FileOutputStream(file)) {
                Unpack.copy(in, out, item);
                out.getFD().sync();
            }
            if (isWeb) {
                folders.add(latest.version(), latest.isByAppKey(), target -> {
                    try (InputStream zip = new FileInputStream(file)) {
                        Unpack.zip(zip, target);
                    }
                });
            } else {
                phone.apkCheck().check(file, latest.version());
                folders.addApk(latest.version(), file);
            }
        } finally {
            file.delete();
        }
        return true;
    }

    private byte[] list() throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[Latest.MOST_BYTES];
        try (InputStream in = site.open("latest")) {
            for (int count; bytes.size() <= Latest.MOST_BYTES && (count = in.read(buffer)) > 0; ) bytes.write(buffer, 0, count);
        }
        return bytes.toByteArray();
    }
}
