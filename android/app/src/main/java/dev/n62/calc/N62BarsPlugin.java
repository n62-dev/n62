// SPDX-License-Identifier: GPL-3.0-or-later
package dev.n62.calc;

import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * A266: the status and navigation bars follow the look's screen colour (app/src/theme/bars.ts, called by lookApply.ts).
 * set({color: "#rrggbb", light: boolean}) puts the window's background behind the bars in `color` (from Android 15 the
 * bar colours are ignored and the window shows through), below API 35 also the bars' own colours, and sets the icons:
 * `light` true means a light colour and dark icons. styles.xml keeps the N62 Dark values for the splash and the first frame.
 * Capacitor's own SystemBars plugin resets the decor view's background to the theme's and the icons to the scheme of the
 * launch, at load and on every configuration change (A266f1): the values kept here are put back after it.
 */
@CapacitorPlugin(name = "N62Bars")
public class N62BarsPlugin extends Plugin {
    // What the bars show: N62 Dark with light icons until the page's first set (styles.xml's first frame). Main thread only.
    private int color;
    private boolean light;

    @Override
    public void load() {
        color = getContext().getColor(R.color.n62_dark_bg);
        applyAfterCapacitor();
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        applyAfterCapacitor();
    }

    @PluginMethod
    public void set(PluginCall call) {
        final String hex = call.getString("color");
        final boolean wantLight = Boolean.TRUE.equals(call.getBoolean("light"));
        final int wanted;
        try {
            wanted = Color.parseColor(hex);
        } catch (RuntimeException e) { // null or not a colour
            call.reject("color must be #rrggbb");
            return;
        }
        if (getActivity() == null) {
            call.reject("no activity");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                color = wanted;
                light = wantLight;
                apply();
                call.resolve();
            } catch (RuntimeException e) {
                call.reject(e.getMessage());
            }
        });
    }

    /** Posted: SystemBars sets its own values in the same turn (and posts them at load, before ours), so ours come last. */
    private void applyAfterCapacitor() {
        getBridge().executeOnMainThread(this::apply);
    }

    private void apply() {
        Window window = getActivity().getWindow();
        window.setBackgroundDrawable(new ColorDrawable(color));
        if (Build.VERSION.SDK_INT < 35) { // 35 and up ignore both (edge to edge)
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(window, window.getDecorView());
        c.setAppearanceLightStatusBars(light);
        c.setAppearanceLightNavigationBars(light);
    }
}
