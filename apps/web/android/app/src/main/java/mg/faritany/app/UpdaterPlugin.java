package mg.faritany.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The updater, as seen from the web app (src/native-update.ts). See WebUpdates for how it works. */
@CapacitorPlugin(name = "FaritanyUpdater")
public class UpdaterPlugin extends Plugin {

    /** A new build that has not called ready() this long after it was switched to is rolled back. */
    private static final long READY_WITHIN_MS = 30_000;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private Runnable pendingRollback;
    private WebUpdates.Offer offer;
    private boolean busy;

    @PluginMethod
    public void plan(PluginCall call) {
        String version = call.getString("version");
        Context c = getContext();
        worker.execute(() -> {
            try {
                WebUpdates.Offer o = WebUpdates.plan(c, version);
                synchronized (this) {
                    offer = o;
                }
                JSObject r = new JSObject();
                r.put("version", o.version);
                r.put("kind", o.kind);
                r.put("bytes", o.plan == null ? -1 : o.plan.bytes);
                r.put("files", o.plan == null ? -1 : o.plan.download.size());
                r.put("removed", o.plan == null ? -1 : o.plan.remove.size());
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void apply(PluginCall call) {
        String version = call.getString("version");
        Context c = getContext();
        synchronized (this) {
            if (busy) {
                call.reject("An update is already running");
                return;
            }
            busy = true;
        }
        worker.execute(() -> {
            try {
                WebUpdates.Offer o;
                synchronized (this) {
                    o = offer;
                }
                if (o == null || !o.version.equals(version)) o = WebUpdates.plan(c, version);
                JSObject r = new JSObject();
                r.put("kind", o.kind);
                if ("web".equals(o.kind)) {
                    File dir = WebUpdates.stage(c, o, this::progress);
                    WebUpdates.switchTo(c, dir);
                    call.resolve(r);
                    main.postDelayed(() -> {
                        armRollback();
                        getBridge().setServerBasePath(dir.getAbsolutePath());
                    }, 300);
                } else if (Build.VERSION.SDK_INT >= 26 && !c.getPackageManager().canRequestPackageInstalls()) {
                    // Android asks once whether Faritany may install its updates.
                    Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    c.startActivity(i);
                    r.put("needsPermission", true);
                    call.resolve(r);
                } else {
                    File apk = WebUpdates.downloadApk(c, o.version, this::progress);
                    Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", apk);
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(uri, "application/vnd.android.package-archive");
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    c.startActivity(i);
                    r.put("installing", true);
                    call.resolve(r);
                }
            } catch (Exception e) {
                call.reject(e.getMessage(), e);
            } finally {
                synchronized (this) {
                    busy = false;
                }
            }
        });
    }

    /** The web app started: keep this build, delete the others. */
    @PluginMethod
    public void ready(PluginCall call) {
        Context c = getContext();
        main.post(() -> {
            if (pendingRollback != null) main.removeCallbacks(pendingRollback);
            pendingRollback = null;
        });
        worker.execute(() -> {
            WebUpdates.ready(c);
            JSObject r = new JSObject();
            File d = WebUpdates.active(c);
            r.put("downloaded", d != null);
            r.put("versionCode", WebUpdates.versionCode(c));
            call.resolve(r);
        });
    }

    private void armRollback() {
        if (pendingRollback != null) main.removeCallbacks(pendingRollback);
        pendingRollback = () -> {
            pendingRollback = null;
            File prev = WebUpdates.rollBack(getContext());
            if (prev != null) getBridge().setServerBasePath(prev.getAbsolutePath());
            else getBridge().setServerAssetPath("public");
        };
        main.postDelayed(pendingRollback, READY_WITHIN_MS);
    }

    private void progress(long done, long total) {
        JSObject p = new JSObject();
        p.put("done", done);
        p.put("total", total);
        notifyListeners("progress", p);
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdownNow();
    }
}
