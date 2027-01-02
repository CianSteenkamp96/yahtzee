package app.dice;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import app.dice.updates.Updates;
import app.dice.updates.UpdatesPlugin;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/** The only screen: the web app, as large as the phone. */
public class MainActivity extends BridgeActivity {

    /** A page that crashes again this soon would do so for ever. */
    private static final long SOON_MS = 30_000;
    /** In percent, and as much as Android itself can ask. The page is tested up to here. */
    private static final int LARGEST_TEXT = 200;
    private static long lastCrash = -SOON_MS;

    private Updates updates;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenPlugin.class);
        registerPlugin(UpdatesPlugin.class);
        registerPlugin(GameFilesPlugin.class);
        updates = Updates.of(this);
        bridgeBuilder.setServerPath(updates.start(this, savedInstanceState == null));
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                goBack();
            }
        });
        // Without a WebView there is no bridge, and Capacitor says so on the screen.
        if (bridge == null) return;
        WebSettings page = bridge.getWebView().getSettings();
        page.setTextZoom(Math.min(page.getTextZoom(), LARGEST_TEXT));
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                return updates.crashed() || startAgain();
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        updates.resumed(bridge != null && bridge.isMinimumWebViewInstalled());
    }

    @Override
    public void onPause() {
        updates.paused();
        super.onPause();
    }

    /** The page keeps its own history, see decision 0010. On the start the app goes to the background. */
    private void goBack() {
        WebView page = bridge == null ? null : bridge.getWebView();
        if (page != null && page.canGoBack()) page.goBack();
        else moveTaskToBack(true);
    }

    /** Makes a new page after a crash of the old one. `false` lets Android close the app. */
    private boolean startAgain() {
        long now = SystemClock.elapsedRealtime();
        boolean isAgain = now - lastCrash < SOON_MS;
        lastCrash = now;
        if (!isAgain) recreate();
        return !isAgain;
    }
}
