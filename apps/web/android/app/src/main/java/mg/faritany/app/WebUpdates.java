package mg.faritany.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.plugin.WebView;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PublicKey;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

/**
 * Updates of the Android app, in two kinds.
 *
 * <p>Web update (the usual case): the release's bundle.json lists every web file with its
 * SHA-256. Only the files whose hash the running build does not have are downloaded; the
 * others are copied from the running build. The new build goes in files/updates/v&lt;version&gt;
 * and Capacitor serves it from there. Once it has started (ready()), every other build folder
 * is deleted, so obsolete files go with it. A build that does not start is rolled back.
 *
 * <p>APK update: when the release needs a newer Android shell (its native level is higher than
 * this APK's), the new APK is downloaded, checked to be signed with this app's own key and
 * handed to Android's installer.
 *
 * <p>Nothing is trusted unless bundle.json is signed with the release key, the key this APK
 * itself is signed with.
 */
final class WebUpdates {

    static final String RELEASES = "https://github.com/Heritiana-Ankatso/Faritany/releases/download/v";
    static final String MANIFEST = "bundle.json";
    static final String SIGNATURE = "bundle.json.sig";
    static final String APK = "Faritany.apk";
    static final long MAX_APK = 200L * 1024 * 1024;
    private static final String PREFS = "faritany.updates";
    private static final String DIR = "updates";
    private static final String STAGING = ".staging";

    interface Progress {
        void at(long done, long total);
    }

    private WebUpdates() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static File root(Context c) {
        return new File(c.getFilesDir(), DIR);
    }

    static File apkDir(Context c) {
        return new File(c.getCacheDir(), DIR);
    }

    static long versionCode(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return PackageInfoCompat.getLongVersionCode(p);
        } catch (PackageManager.NameNotFoundException e) {
            return -1;
        }
    }

    /** The folder of the downloaded build being served, or null when the APK's own files are. */
    static File active(Context c) {
        String name = prefs(c).getString("active", "");
        if (name.isEmpty()) return null;
        File d = new File(root(c), name);
        return new File(d, MANIFEST).isFile() ? d : null;
    }

    /**
     * Called before Capacitor starts. After a new APK, downloaded builds are dropped (the APK
     * carries newer files; Capacitor also ignores the old path then). A downloaded build that
     * was started twice without reaching ready() is rolled back.
     */
    static void onLaunch(Context c) {
        SharedPreferences p = prefs(c);
        String code = Long.toString(versionCode(c));
        if (!code.equals(p.getString("binary", ""))) {
            deleteTree(root(c));
            deleteTree(apkDir(c));
            p.edit().clear().putString("binary", code).apply();
            setServedPath(c, null);
            return;
        }
        if (active(c) != null && !p.getBoolean("confirmed", true)) {
            int launches = p.getInt("launches", 0) + 1;
            if (launches >= 2) rollBack(c);
            else p.edit().putInt("launches", launches).apply();
        }
    }

    /** The build being served failed: serve the one before it (or the APK's own) and forget the failed version. */
    static File rollBack(Context c) {
        SharedPreferences p = prefs(c);
        String failed = p.getString("active", "");
        String previous = p.getString("previous", "");
        File prev = previous.isEmpty() ? null : new File(root(c), previous);
        if (prev != null && !new File(prev, MANIFEST).isFile()) prev = null;
        p.edit()
            .putString("active", prev == null ? "" : previous)
            .putString("previous", "")
            .putBoolean("confirmed", true)
            .putInt("launches", 0)
            .putString("failed", failed.startsWith("v") ? failed.substring(1) : failed)
            .apply();
        if (!failed.isEmpty()) deleteTree(new File(root(c), failed));
        setServedPath(c, prev);
        return prev;
    }

    /** The running build started: keep it and delete every other build and downloaded APK. */
    static void ready(Context c) {
        SharedPreferences p = prefs(c);
        p.edit().putBoolean("confirmed", true).putInt("launches", 0).putString("previous", "").apply();
        File keep = active(c);
        File[] dirs = root(c).listFiles();
        if (dirs != null) for (File d : dirs) if (keep == null || !d.equals(keep)) deleteTree(d);
        deleteTree(apkDir(c));
    }

    /** Remembers the folder Capacitor serves at its next start (null: the APK's own files). */
    static void setServedPath(Context c, File dir) {
        c.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(WebView.CAP_SERVER_PATH, dir == null ? "" : dir.getAbsolutePath())
            .apply();
    }

    // ------------------------------------------------------------------ reading builds

    static UpdateManifest builtIn(Context c) throws IOException {
        try (InputStream in = c.getAssets().open("public/" + MANIFEST)) {
            return UpdateManifest.parse(readAll(in, 4L * 1024 * 1024));
        }
    }

    static UpdateManifest running(Context c) throws IOException {
        File d = active(c);
        if (d == null) return builtIn(c);
        try (InputStream in = new FileInputStream(new File(d, MANIFEST))) {
            return UpdateManifest.parse(readAll(in, 4L * 1024 * 1024));
        }
    }

    static InputStream openRunning(Context c, String path) throws IOException {
        File d = active(c);
        if (d == null) return c.getAssets().open("public/" + path);
        return new FileInputStream(new File(d, path));
    }

    // ------------------------------------------------------------------ the release key

    /** The certificate this APK is signed with (exactly one signer expected). */
    static X509Certificate ownCertificate(Context c) throws IOException {
        return certificateOf(c.getPackageManager(), c.getPackageName(), null);
    }

    @SuppressWarnings("deprecation")
    static X509Certificate certificateOf(PackageManager pm, String pkg, String archive) throws IOException {
        Signature[] sigs;
        PackageInfo info;
        try {
            if (Build.VERSION.SDK_INT >= 28) {
                int flags = PackageManager.GET_SIGNING_CERTIFICATES;
                info = archive == null ? pm.getPackageInfo(pkg, flags) : pm.getPackageArchiveInfo(archive, flags);
                sigs = info == null || info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
            } else {
                int flags = PackageManager.GET_SIGNATURES;
                info = archive == null ? pm.getPackageInfo(pkg, flags) : pm.getPackageArchiveInfo(archive, flags);
                sigs = info == null ? null : info.signatures;
            }
        } catch (PackageManager.NameNotFoundException e) {
            throw new IOException(e);
        }
        if (sigs == null || sigs.length != 1) throw new IOException("Expected one signer, found " + (sigs == null ? 0 : sigs.length));
        try {
            return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(sigs[0].toByteArray()));
        } catch (CertificateException e) {
            throw new IOException(e);
        }
    }

    // ------------------------------------------------------------------ planning

    static final class Offer {

        final String version;
        final String kind; // "web" or "apk"
        final UpdateManifest manifest;
        final byte[] manifestBytes;
        final UpdateManifest.Plan plan; // null for "apk"

        Offer(String version, String kind, UpdateManifest manifest, byte[] manifestBytes, UpdateManifest.Plan plan) {
            this.version = version;
            this.kind = kind;
            this.manifest = manifest;
            this.manifestBytes = manifestBytes;
            this.plan = plan;
        }
    }

    /** Downloads and checks the release's file list, and works out what the update takes. */
    static Offer plan(Context c, String version) throws IOException {
        if (version == null || !UpdateManifest.VERSION.matcher(version).matches()) throw new IOException("Bad version " + version);
        if (version.equals(prefs(c).getString("failed", ""))) throw new IOException("Version " + version + " did not start here before");
        byte[] mBytes = download(RELEASES + version + "/" + MANIFEST, 4L * 1024 * 1024);
        byte[] sig = download(RELEASES + version + "/" + SIGNATURE, 16 * 1024);
        PublicKey key = ownCertificate(c).getPublicKey();
        if (!UpdateManifest.verify(mBytes, sig, key)) throw new IOException("bundle.json is not signed with the release key");
        UpdateManifest m = UpdateManifest.parse(mBytes);
        if (!version.equals(m.version)) throw new IOException("bundle.json is for version " + m.version + ", not " + version);
        int ownLevel = builtIn(c).nativeLevel;
        if (m.nativeLevel > ownLevel) return new Offer(version, "apk", m, mBytes, null);
        if (m.nativeLevel < ownLevel) throw new IOException("Release " + version + " is for an older app");
        return new Offer(version, "web", m, mBytes, m.planFrom(running(c)));
    }

    // ------------------------------------------------------------------ web update

    /** Builds the new version's folder (downloading only what is missing) and returns it. */
    static File stage(Context c, Offer o, Progress progress) throws IOException {
        File root = root(c);
        File staging = new File(root, STAGING);
        deleteTree(staging);
        if (!staging.mkdirs()) throw new IOException("Cannot create " + staging);
        try {
            long done = 0;
            Map<String, File> fetched = new HashMap<>();
            for (UpdateManifest.Entry f : o.plan.download) {
                File out = target(staging, f.path);
                File same = fetched.get(f.sha256);
                if (same != null) {
                    copy(new FileInputStream(same), out, f.sha256, f.size);
                    continue;
                }
                byte[] bytes = download(RELEASES + o.version + "/f-" + f.sha256, f.size);
                if (bytes.length != f.size || !UpdateManifest.sha256(bytes).equals(f.sha256)) throw new IOException("Wrong content for " + f.path);
                try (OutputStream os = new FileOutputStream(out)) {
                    os.write(bytes);
                }
                fetched.put(f.sha256, out);
                done += f.size;
                if (progress != null) progress.at(done, o.plan.bytes);
            }
            Map<String, Long> sizes = new HashMap<>();
            Map<String, String> hashes = new HashMap<>();
            for (UpdateManifest.Entry f : o.manifest.files) {
                sizes.put(f.path, f.size);
                hashes.put(f.path, f.sha256);
            }
            for (Map.Entry<String, String> k : o.plan.keep.entrySet()) {
                String path = k.getKey();
                copy(openRunning(c, k.getValue()), target(staging, path), hashes.get(path), sizes.get(path));
            }
            try (OutputStream os = new FileOutputStream(new File(staging, MANIFEST))) {
                os.write(o.manifestBytes);
            }
            File done1 = new File(root, "v" + o.version);
            File activeNow = active(c);
            if (activeNow != null && activeNow.equals(done1)) throw new IOException("Version " + o.version + " is already running");
            deleteTree(done1);
            if (!staging.renameTo(done1)) throw new IOException("Cannot move the new files in place");
            return done1;
        } catch (IOException | RuntimeException e) {
            deleteTree(staging);
            throw e;
        }
    }

    /** Serves the staged folder from the next page load on; ready() must follow or it is rolled back. */
    static void switchTo(Context c, File dir) {
        SharedPreferences p = prefs(c);
        String current = p.getString("active", "");
        p.edit()
            .putString("previous", current)
            .putString("active", dir.getName())
            .putBoolean("confirmed", false)
            .putInt("launches", 0)
            .apply();
        setServedPath(c, dir);
    }

    // ------------------------------------------------------------------ APK update

    /** Downloads the release's APK and checks it is this app, newer, signed with this app's key. */
    static File downloadApk(Context c, String version, Progress progress) throws IOException {
        File dir = apkDir(c);
        deleteTree(dir);
        if (!dir.mkdirs()) throw new IOException("Cannot create " + dir);
        File apk = new File(dir, "Faritany-" + version + ".apk");
        HttpURLConnection con = open(RELEASES + version + "/" + APK);
        try {
            long total = con.getContentLengthLong();
            if (total > MAX_APK) throw new IOException("APK too big");
            try (InputStream in = con.getInputStream(); OutputStream os = new FileOutputStream(apk)) {
                byte[] buf = new byte[64 * 1024];
                long done = 0;
                int n;
                while ((n = in.read(buf)) > 0) {
                    done += n;
                    if (done > MAX_APK) throw new IOException("APK too big");
                    os.write(buf, 0, n);
                    if (progress != null) progress.at(done, total);
                }
            }
        } finally {
            con.disconnect();
        }
        PackageManager pm = c.getPackageManager();
        PackageInfo info = pm.getPackageArchiveInfo(apk.getAbsolutePath(), 0);
        if (info == null || !c.getPackageName().equals(info.packageName)) {
            deleteTree(dir);
            throw new IOException("The download is not this app");
        }
        if (PackageInfoCompat.getLongVersionCode(info) <= versionCode(c)) {
            deleteTree(dir);
            throw new IOException("The download is not newer than this app");
        }
        if (!Arrays.equals(encoded(certificateOf(pm, null, apk.getAbsolutePath())), encoded(ownCertificate(c)))) {
            deleteTree(dir);
            throw new IOException("The download is not signed with this app's key");
        }
        return apk;
    }

    private static byte[] encoded(X509Certificate cert) throws IOException {
        try {
            return cert.getEncoded();
        } catch (CertificateException e) {
            throw new IOException(e);
        }
    }

    // ------------------------------------------------------------------ files and network

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        con.setInstanceFollowRedirects(true); // github.com redirects release files to its download host
        con.setRequestProperty("Accept", "application/octet-stream");
        int status = con.getResponseCode();
        if (status != 200) {
            con.disconnect();
            throw new IOException("HTTP " + status + " for " + url);
        }
        if (!"https".equals(con.getURL().getProtocol())) {
            con.disconnect();
            throw new IOException("Not https: " + con.getURL());
        }
        return con;
    }

    static byte[] download(String url, long max) throws IOException {
        HttpURLConnection con = open(url);
        try (InputStream in = con.getInputStream()) {
            return readAll(in, max);
        } finally {
            con.disconnect();
        }
    }

    static byte[] readAll(InputStream in, long max) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) {
            if (out.size() + n > max) throw new IOException("Larger than expected");
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }

    private static File target(File base, String path) throws IOException {
        if (!UpdateManifest.safePath(path)) throw new IOException("Unsafe path " + path);
        File f = new File(base, path);
        if (!f.getCanonicalPath().startsWith(base.getCanonicalPath() + File.separator)) throw new IOException("Unsafe path " + path);
        File parent = f.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IOException("Cannot create " + parent);
        return f;
    }

    /** Copies in to out, checking the content against the expected hash and size. */
    private static void copy(InputStream in, File out, String sha256, Long size) throws IOException {
        MessageDigest md;
        try {
            md = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
        long n = 0;
        try (InputStream src = in; OutputStream os = new FileOutputStream(out)) {
            byte[] buf = new byte[64 * 1024];
            int k;
            while ((k = src.read(buf)) > 0) {
                md.update(buf, 0, k);
                os.write(buf, 0, k);
                n += k;
            }
        }
        if (sha256 == null || size == null || n != size || !UpdateManifest.hex(md.digest()).equals(sha256)) {
            throw new IOException("Kept file changed: " + out.getName());
        }
    }

    static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.isDirectory() ? f.listFiles() : null;
        if (kids != null) for (File k : kids) deleteTree(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
