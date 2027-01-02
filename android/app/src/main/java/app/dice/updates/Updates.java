package app.dice.updates;

import android.app.Activity;
import android.content.Context;
import android.content.res.AssetManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;
import app.dice.R;
import com.getcapacitor.JSObject;
import com.getcapacitor.ServerPath;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Which version runs, and new ones. It is there before the page is, and works without it. One for each process.
 * See decision 0015.
 */
public final class Updates {

    /** Not right after a search that failed, such as on a train. */
    private static final long PAUSE = 15 * 60_000;
    /** Below this, and below a tenth of the phone, Chromium gives pages much less room. */
    private static final long LITTLE_ROOM = 2_000_000_000;
    private static Updates one;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Context app;
    private final Folders folders;
    private final Runs runs;
    private final Installer installer;
    private final Search search;
    private final int apk;
    private final Runnable giveUp = this::fail;
    private Activity screen;
    private Runnable listener = () -> {};
    private long shownAt;
    private long triedAt = -PAUSE;
    private volatile boolean isSearching;
    private volatile String result;

    public static synchronized Updates of(Activity screen) {
        if (one == null) one = new Updates(screen.getApplicationContext());
        return one;
    }

    private Updates(Context app) {
        this.app = app;
        // Never in a copy of the phone: what is here belongs to this installed app.
        folders = new Folders(new File(app.getNoBackupFilesDir(), "versions"));
        installer = new Installer(app);
        apk = (int) installer.version();
        runs = new Runs(folders, apk, this::copyPageOfApk, Updates::log);
        int side = app.getResources().getInteger(R.integer.side);
        Search.Phone phone = new Search.Phone(app.getPackageName(), apk, side, Build.VERSION.SDK_INT, this::room, installer::check);
        search = new Search(folders, new Site(app.getString(R.string.update_address)), phone, updateKey(), installer.keys());
    }

    // What MainActivity tells, always on the main thread.

    /** The page to show. `isOpened`: someone opened the app, and Android does not only make the same screen again. */
    public ServerPath start(Activity screen, boolean isOpened) {
        this.screen = screen;
        Choice.Run run = runs.start(isOpened);
        return run.isApk()
            ? new ServerPath(ServerPath.PathType.ASSET_PATH, "public")
            : new ServerPath(ServerPath.PathType.BASE_PATH, folders.pageOf(run.version()).getPath());
    }

    /** `canShow`: without a good WebView no version works, and that is not its fault. */
    public void resumed(boolean canShow) {
        long left = canShow ? runs.resumed() : Runs.NEVER;
        if (!canShow) runs.paused(0);
        if (left != Runs.NEVER) {
            shownAt = SystemClock.elapsedRealtime();
            main.postDelayed(giveUp, left);
        }
        boolean isLongAgo = SystemClock.elapsedRealtime() - triedAt >= PAUSE;
        if (isLongAgo && Search.isTime(runs.searched(), System.currentTimeMillis())) search(false);
        // Someone may come back from the settings of Android.
        listener.run();
    }

    public void paused() {
        main.removeCallbacks(giveUp);
        if (shownAt != 0) runs.paused(SystemClock.elapsedRealtime() - shownAt);
        shownAt = 0;
    }

    /** The page crashed. `true` if the version before it comes back now. In the background it is Android that needs the memory. */
    public boolean crashed() {
        return shownAt != 0 && fail();
    }

    private boolean fail() {
        main.removeCallbacks(giveUp);
        shownAt = 0;
        if (!runs.fail()) return false;
        screen.recreate();
        return true;
    }

    // What the page asks, on a thread of Capacitor.

    void listen(Runnable listener) {
        this.listener = listener;
    }

    void answered(String version, String answer) {
        if (runs.answered(version, answer)) main.post(() -> screen.recreate());
        else if (!runs.isOnTrial()) main.removeCallbacks(giveUp);
        listener.run();
    }

    JSObject status() {
        int waiting = folders.waitingApk(apk);
        int next = Math.max(runs.next(), waiting);
        int failed = runs.failed();
        long room = room();
        JSObject status = new JSObject();
        status.put("next", orNull(next > runs.version() ? Version.nameOf(next) : null));
        status.put("isApk", next == waiting);
        status.put("mayInstall", installer.isAllowed());
        status.put("isSearching", isSearching);
        status.put("result", orNull(result));
        status.put("failed", orNull(failed > 0 ? Version.nameOf(failed) : null));
        status.put("hasGoneBack", runs.hasGoneBack());
        status.put("isAlmostFull", room < LITTLE_ROOM || room < app.getNoBackupFilesDir().getTotalSpace() / 10);
        return status;
    }

    /** Without this the page would not see the name at all. */
    private static Object orNull(String text) {
        return text == null ? JSONObject.NULL : text;
    }

    /** `isAsked`: a person wants it now, also for a version that failed before. */
    synchronized void search(boolean isAsked) {
        if (isSearching) return;
        isSearching = true;
        triedAt = SystemClock.elapsedRealtime();
        if (isAsked) runs.forgive();
        listener.run();
        worker.execute(() -> {
            result = searchNow(isAsked);
            isSearching = false;
            listener.run();
        });
    }

    private String searchNow(boolean isAsked) {
        try {
            search();
        } catch (Search.NoRoom problem) {
            return "full";
        } catch (Search.TooOld problem) {
            runs.searched(System.currentTimeMillis());
            return "old-android";
        } catch (Refused problem) {
            // Trying it again at every start would change nothing.
            runs.searched(System.currentTimeMillis());
            return "refused";
        } catch (IOException | RuntimeException problem) {
            return isAsked ? "connection" : null;
        }
        runs.searched(System.currentTimeMillis());
        return "newest";
    }

    /** Says in the log of the phone what was wrong. It never says who plays or what. */
    private void search() throws IOException {
        try {
            search.search();
        } catch (IOException | RuntimeException problem) {
            log(problem);
            throw problem;
        }
    }

    /** Uses the newest that is here. The page saved everything first. */
    void useNext() {
        int waiting = folders.waitingApk(apk);
        if (waiting <= runs.next()) {
            main.post(() -> {
                paused();
                runs.startNext();
                screen.recreate();
            });
            return;
        }
        worker.execute(() -> {
            try {
                installer.check(folders.apkOf(waiting), waiting);
                installer.ask(screen, folders.apkOf(waiting), how -> worker.execute(() -> tell(how, waiting)));
            } catch (IOException | RuntimeException problem) {
                log(problem);
                tell("not-installed", waiting);
            }
        });
    }

    void askPermission() {
        main.post(() -> installer.allow(screen));
    }

    /** What Android does not want would be offered for ever. So the next search takes it afresh, or a newer one. */
    private void tell(String how, int version) {
        if (how.equals("not-installed")) folders.removeApk(version);
        result = how;
        listener.run();
    }

    private static void log(Exception problem) {
        Log.w("Updates", problem);
    }

    private long room() {
        return app.getNoBackupFilesDir().getUsableSpace();
    }

    /** `null` when this app was built without one. Then only the key of the app itself counts. */
    private PublicKey updateKey() {
        String key = app.getString(R.string.update_key);
        if (key.isEmpty()) return null;
        try {
            return KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Base64.decode(key, Base64.DEFAULT)));
        } catch (GeneralSecurityException | IllegalArgumentException problem) {
            // The app must open, and can still be updated with its own key.
            log(problem);
            return null;
        }
    }

    private void copyPageOfApk(File target) throws IOException {
        copy(app.getAssets(), "public", target);
    }

    private static void copy(AssetManager assets, String from, File to) throws IOException {
        for (String name : assets.list(from)) {
            String path = from + "/" + name;
            File file = new File(to, name);
            if (assets.list(path).length > 0) {
                if (!file.mkdirs()) throw new IOException("No room for a folder");
                copy(assets, path, file);
                continue;
            }
            try (InputStream in = assets.open(path); OutputStream out = new FileOutputStream(file)) {
                byte[] buffer = new byte[16384];
                for (int count; (count = in.read(buffer)) > 0; ) out.write(buffer, 0, count);
            }
        }
    }
}
