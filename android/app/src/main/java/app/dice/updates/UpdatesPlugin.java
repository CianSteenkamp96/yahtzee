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

    /** The page is there. */
    @PluginMethod
    public void ready(PluginCall call) {
        updates.answered(call.getString("version", ""), call.getString("answer", ""));
        call.resolve();
    }

    @PluginMethod
    public void look(PluginCall call) {
        updates.look(true);
        call.resolve();
    }

    @PluginMethod
    public void use(PluginCall call) {
        updates.use();
        call.resolve();
    }

    @PluginMethod
    public void allow(PluginCall call) {
        updates.allow();
        call.resolve();
    }
}
