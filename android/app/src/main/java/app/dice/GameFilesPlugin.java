package app.dice;

import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * What the page can ask about the files with finished games, see `src/platform/android-game-files.ts`. An older page can run
 * here after going back. So add methods, and never change one.
 */
@CapacitorPlugin(name = "GameFiles")
public class GameFilesPlugin extends Plugin {

    private interface Work {
        JSObject run() throws Exception;
    }

    /** Capacitor has one thread for all plugins. A slow disk would keep a new version from saying that it is ready. */
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private GameFiles files;

    @Override
    public void load() {
        // Android never copies this folder, and it is not the one of the web view.
        files = new GameFiles(new File(getContext().getNoBackupFilesDir(), "games"));
    }

    @PluginMethod
    public void names(PluginCall call) {
        answer(call, () -> new JSObject().put("names", new JSArray(files.names())));
    }

    @PluginMethod
    public void read(PluginCall call) {
        answer(call, () -> {
            JSArray texts = new JSArray();
            for (String text : files.read(call.getArray("names").toList())) texts.put(text == null ? JSONObject.NULL : text);
            return new JSObject().put("texts", texts);
        });
    }

    @PluginMethod
    public void add(PluginCall call) {
        answer(call, () -> {
            JSONArray games = call.getArray("games");
            List<String> failed = new ArrayList<>();
            for (int i = 0; i < games.length(); i++) {
                JSONObject game = games.getJSONObject(i);
                String name = game.getString("name");
                try {
                    files.add(name, game.getString("text"));
                } catch (Exception | OutOfMemoryError problem) {
                    log(problem);
                    failed.add(name);
                }
            }
            files.sync();
            return new JSObject().put("failed", new JSArray(failed));
        });
    }

    /** Whatever goes wrong here, the app goes on. Nobody would catch it on this thread. */
    private static void answer(PluginCall call, Work work) {
        worker.execute(() -> {
            try {
                call.resolve(work.run());
            } catch (Throwable problem) {
                log(problem);
                call.reject("Could not do that");
            }
        });
    }

    private static void log(Throwable problem) {
        Log.w("GameFiles", problem);
    }
}
