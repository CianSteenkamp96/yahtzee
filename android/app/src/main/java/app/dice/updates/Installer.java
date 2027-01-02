package app.dice.updates;

import static android.content.pm.PackageInstaller.STATUS_FAILURE_ABORTED;
import static android.content.pm.PackageInstaller.STATUS_FAILURE_STORAGE;
import static android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION;
import static android.content.pm.PackageInstaller.STATUS_SUCCESS;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageInstaller.SessionInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import androidx.core.content.pm.PackageInfoCompat;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.PublicKey;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;

/** Gives an APK to Android, which asks the person before it does anything. */
final class Installer {

    private final Context app;

    Installer(Context app) {
        this.app = app;
    }

    /** The keys that this app is signed with. */
    List<PublicKey> keys() {
        List<PublicKey> keys = new ArrayList<>();
        try {
            CertificateFactory certificates = CertificateFactory.getInstance("X.509");
            for (Signature each : now(own(flags()))) {
                keys.add(certificates.generateCertificate(new ByteArrayInputStream(each.toByteArray())).getPublicKey());
            }
        } catch (CertificateException | RuntimeException problem) {
            // The app opens without them, and the update key still works.
            Log.w("Updates", problem);
        }
        return keys;
    }

    long version() {
        return PackageInfoCompat.getLongVersionCode(own(0));
    }

    /** Android checks this again. We do it first, so that nobody gets a question about a wrong app. */
    void check(File apk, int version) throws Refused {
        PackageInfo info = app.getPackageManager().getPackageArchiveInfo(apk.getPath(), flags());
        if (info == null) throw new Refused("Not an app");
        if (!app.getPackageName().equals(info.packageName)) throw new Refused("Another app: " + info.packageName);
        long code = PackageInfoCompat.getLongVersionCode(info);
        if (code != version || code <= version()) throw new Refused("Another version: " + code);
        // A new key is fine when the old one vouches for it.
        if (!ever(info).containsAll(now(own(flags())))) throw new Refused("Another key");
    }

    boolean isAllowed() {
        return app.getPackageManager().canRequestPackageInstalls();
    }

    void allow(Activity screen) {
        Uri us = Uri.fromParts("package", app.getPackageName(), null);
        screen.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, us));
    }

    /** Android shows its question over `screen`. `tell` gets how it ended, but not after a success: then this app is over. */
    void ask(Activity screen, File apk, Consumer<String> tell) throws IOException {
        PackageInstaller installer = app.getPackageManager().getPackageInstaller();
        for (SessionInfo old : installer.getMySessions()) installer.abandonSession(old.getSessionId());
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(app.getPackageName());
        params.setSize(apk.length());
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        int id = installer.createSession(params);
        String action = app.getPackageName() + ".INSTALL_" + id;
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("app", 0, apk.length())) {
                byte[] buffer = new byte[65536];
                for (int count; (count = in.read(buffer)) > 0; ) out.write(buffer, 0, count);
                session.fsync(out);
            }
            BroadcastReceiver receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent answer) {
                    int status = answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                    Intent question = IntentCompat.getParcelableExtra(answer, Intent.EXTRA_INTENT, Intent.class);
                    if (status == STATUS_PENDING_USER_ACTION && question != null) {
                        screen.startActivity(question);
                        return;
                    }
                    app.unregisterReceiver(this);
                    if (status == STATUS_SUCCESS) return;
                    // Before the APK goes, or nobody could find out why.
                    String why = answer.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                    Log.w("Updates", "Android did not install it: " + status + " " + why);
                    tell.accept(nameOf(status));
                }
            };
            ContextCompat.registerReceiver(app, receiver, new IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED);
            // Android writes its answer in the message, so it must be one that can change.
            int canChange = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            Intent message = new Intent(action).setPackage(app.getPackageName());
            session.commit(PendingIntent.getBroadcast(app, id, message, canChange).getIntentSender());
        } catch (IOException | RuntimeException problem) {
            installer.abandonSession(id);
            throw problem;
        }
    }

    /** One of the words in `src/platform/android-updates.ts`. */
    private static String nameOf(int status) {
        return switch (status) {
            case STATUS_FAILURE_ABORTED -> "declined";
            case STATUS_FAILURE_STORAGE -> "full";
            default -> "not-installed";
        };
    }

    private PackageInfo own(int flags) {
        try {
            return app.getPackageManager().getPackageInfo(app.getPackageName(), flags);
        } catch (PackageManager.NameNotFoundException problem) {
            throw new IllegalStateException(problem);
        }
    }

    /** Both ways, because Android 9 does not always tell the new way for a file. */
    private static int flags() {
        int old = PackageManager.GET_SIGNATURES;
        return Build.VERSION.SDK_INT >= 28 ? old | PackageManager.GET_SIGNING_CERTIFICATES : old;
    }

    /** The certificates that sign it now. */
    private static List<Signature> now(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28 && info.signingInfo != null) return Arrays.asList(info.signingInfo.getApkContentsSigners());
        return info.signatures == null ? List.of() : Arrays.asList(info.signatures);
    }

    /** Those, and the ones before. */
    private static List<Signature> ever(PackageInfo info) {
        if (Build.VERSION.SDK_INT < 28) return now(info);
        SigningInfo signing = info.signingInfo;
        boolean hasPast = signing != null && !signing.hasMultipleSigners();
        return hasPast ? Arrays.asList(signing.getSigningCertificateHistory()) : now(info);
    }
}
