// SPDX-License-Identifier: GPL-3.0-or-later
package dev.n62.calc;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/**
 * Plain Capacitor shell. In measurement builds only (BuildConfig.MEASURE, set by N62_MEASURE=1) it logs
 * Java-side timing marks under the logcat tag N62_T, which tools/device_run.py lines up with the JS marks.
 */
public class MainActivity extends BridgeActivity {
    private static final String TAG = "N62_T";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(N62HapticsPlugin.class); // local plugin; must come before super.onCreate
        registerPlugin(N62FilesPlugin.class);
        registerPlugin(N62BarsPlugin.class);
        lockPhonePortrait();
        if (!BuildConfig.MEASURE) {
            super.onCreate(savedInstanceState);
            installBack();
            return;
        }
        long procStartEpoch = System.currentTimeMillis() - (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime());
        long t0 = System.currentTimeMillis();
        Log.i(TAG, "proc-start epoch=" + procStartEpoch);
        super.onCreate(savedInstanceState);
        installBack();
        long t1 = System.currentTimeMillis();
        Log.i(TAG, "activity-created epoch=" + t1 + " sinceProc=" + (t1 - procStartEpoch) + " superOnCreateMs=" + (t1 - t0));
        // `am start --es path "/?bench=1"` loads that page instead (device_run.py bench)
        String path = getIntent() != null ? getIntent().getStringExtra("path") : null;
        if (path != null && getBridge() != null) {
            final WebView wv = getBridge().getWebView();
            final String url = getBridge().getAppUrl() + (path.startsWith("/") ? path : "/" + path);
            wv.post(() -> wv.loadUrl(url));
        }
    }

    /**
     * A318 (F614): the manifest's configChanges holds fontScale, so a new system font size does not recreate the activity (a
     * reload would lose the half-typed line). The WebView reads the scale only when it is made, so it is set here.
     */
    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv != null) {
            wv.getSettings().setTextZoom(Math.round(config.fontScale * 100));
        }
    }

    /**
     * A270: phone landscape has no design yet and the layout overflows sideways, so a phone (smallest width below 600 dp)
     * stays in portrait. A tablet (the wide layout, docs/05 3.9) keeps both orientations. Runs before super.onCreate.
     */
    private void lockPhonePortrait() {
        if (getResources().getConfiguration().smallestScreenWidthDp < 600) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }
    }

    /**
     * Android back acts as Esc for the open layer (R21b, backlog C8). Capacitor has no back handling of its own: the page
     * pushes a history entry while Settings or a sheet is open (app/src/input/backLayer.ts), and back pops it with the
     * WebView's goBack(). With nothing open (Home or CAS, both roots) canGoBack() is false and the page is asked
     * (A271): window.n62RootBack() answers "stay" (it showed "Press back again to leave" and opened its 2 s window) or
     * "leave" (a second back inside it). The page holds the window, so the notice is never skipped; it lives in the
     * clipboard chunk, so until that has loaded, and on no answer within ROOT_ASK_MS or an error, back leaves as before.
     */
    private static final long ROOT_ASK_MS = 400;

    private void installBack() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv != null && wv.canGoBack()) {
                    wv.goBack();
                    return;
                }
                if (wv == null) {
                    leave();
                    return;
                }
                final boolean[] done = {false};
                final Runnable fallback = () -> {
                    if (!done[0]) {
                        done[0] = true;
                        leave();
                    }
                };
                wv.postDelayed(fallback, ROOT_ASK_MS);
                try {
                    wv.evaluateJavascript("window.n62RootBack?.()", answer -> {
                        if (done[0]) return;
                        done[0] = true;
                        wv.removeCallbacks(fallback);
                        if (!"\"stay\"".equals(answer)) leave();
                    });
                } catch (RuntimeException e) {
                    fallback.run();
                }
            }

            private void leave() {
                // Re-enable afterwards: since Android 12 back on the root activity only moves the task to the
                // background, so the activity lives on and must handle back again after it returns from recents.
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }
}
