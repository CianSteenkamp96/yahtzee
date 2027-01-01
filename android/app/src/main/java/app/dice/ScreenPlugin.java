package app.dice;

import static android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The screen of the phone. `src/platform/` decides what it does. */
@CapacitorPlugin(name = "Screen")
public class ScreenPlugin extends Plugin {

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
        int colour = Color.parseColor(call.getString("colour", "#000000"));
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(colour);
            call.resolve();
        });
    }
}
