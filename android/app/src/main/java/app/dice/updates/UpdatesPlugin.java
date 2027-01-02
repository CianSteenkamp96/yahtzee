package app.dice.updates;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * What the page can ask, see `src/platform/android-updates.ts`. An older page can run here after going back. So add methods,
 * and never change one.
 */
@CapacitorPlugin(name = "Updates")
public class UpdatesPlugin extends Plugin {

    private Updates updates;

    @Override
    public void load() {
        updates = Updates.of(getActivity());
        updates.listen(() -> notifyListeners("change", updates.status()));
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(updates.status());
    }

    /** The page is there, and this is what the storage said. */
    @PluginMethod
    public void report(PluginCall call) {
        updates.answered(call.getString("version", ""), call.getString("storage", ""));
        call.resolve();
    }

    @PluginMethod
    public void search(PluginCall call) {
        updates.search(true);
        call.resolve();
    }

    @PluginMethod
    public void useNext(PluginCall call) {
        updates.useNext();
        call.resolve();
    }

    @PluginMethod
    public void askPermission(PluginCall call) {
        updates.askPermission();
        call.resolve();
    }
}
