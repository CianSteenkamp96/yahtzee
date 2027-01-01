package app.dice;

import static android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;

import android.content.res.Configuration;
import android.graphics.Color;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The screen of the phone. `src/platform/` decides what it does. */
@CapacitorPlugin(name = "Screen")
public class ScreenPlugin extends Plugin {

    private Integer colour;

    @PluginMethod
    public void stayOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on"));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** What shows where the page is not. See `src/platform/bars.ts`. */
    @PluginMethod
    public void paint(PluginCall call) {
        int wanted = Color.parseColor(call.getString("colour", "#000000"));
        getActivity().runOnUiThread(() -> {
            colour = wanted;
            background().setBackgroundColor(wanted);
            call.resolve();
        });
    }

    /** Capacitor puts its own colour back then, also a moment later. */
    @Override
    protected void handleOnConfigurationChanged(Configuration changed) {
        super.handleOnConfigurationChanged(changed);
        View background = background();
        background.post(() -> background.post(() -> {
            if (colour != null) background.setBackgroundColor(colour);
        }));
    }

    private View background() {
        return getActivity().getWindow().getDecorView();
    }
}
