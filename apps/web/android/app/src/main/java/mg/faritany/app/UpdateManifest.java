package mg.faritany.app;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PublicKey;
import java.security.Signature;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The list of web files of one build (bundle.json, written by apps/web/bundle-manifest.mjs),
 * and what an update from one list to another needs. No Android calls here, so it is tested
 * on the JVM (app/src/test).
 */
final class UpdateManifest {

    static final int FORMAT = 1;
    static final Pattern VERSION = Pattern.compile("^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2})$");
    private static final Pattern SHA256 = Pattern.compile("^[0-9a-f]{64}$");
    private static final Pattern PATH = Pattern.compile("^[A-Za-z0-9_][A-Za-z0-9._-]*(/[A-Za-z0-9_][A-Za-z0-9._-]*)*$");
    /** No single web file is near this big (the largest, a wasm engine, is under 1 MB). */
    static final long MAX_FILE = 64L * 1024 * 1024;
    static final int MAX_FILES = 2000;

    static final class Entry {

        final String path;
        final String sha256;
        final long size;

        Entry(String path, String sha256, long size) {
            this.path = path;
            this.sha256 = sha256;
            this.size = size;
        }
    }

    /** What to do to go from the running build to a newer one. */
    static final class Plan {

        /** Files to download (by hash), then write at their path. */
        final List<Entry> download;
        /** Files the running build already has: path in the new build to path in the running one. */
        final Map<String, String> keep;
        /** Paths of the running build that the new one no longer has. */
        final List<String> remove;
        final long bytes;

        Plan(List<Entry> download, Map<String, String> keep, List<String> remove, long bytes) {
            this.download = download;
            this.keep = keep;
            this.remove = remove;
            this.bytes = bytes;
        }
    }

    final String version;
    final String build;
    final int nativeLevel;
    final List<Entry> files;

    private UpdateManifest(String version, String build, int nativeLevel, List<Entry> files) {
        this.version = version;
        this.build = build;
        this.nativeLevel = nativeLevel;
        this.files = files;
    }

    /** A path that stays inside the bundle folder: no "..", no leading "/" or ".", plain characters. */
    static boolean safePath(String p) {
        return p != null && p.length() <= 200 && PATH.matcher(p).matches() && !p.equals("bundle.json");
    }

    static UpdateManifest parse(byte[] json) throws IOException {
        try {
            JSONObject o = new JSONObject(new String(json, StandardCharsets.UTF_8));
            if (o.getInt("format") != FORMAT) throw new IOException("Unknown bundle format " + o.get("format"));
            String version = o.getString("version");
            String build = o.optString("build", "");
            int nativeLevel = o.getInt("native");
            if (nativeLevel < 1) throw new IOException("Bad native level " + nativeLevel);
            JSONArray a = o.getJSONArray("files");
            if (a.length() == 0 || a.length() > MAX_FILES) throw new IOException("Bad file count " + a.length());
            List<Entry> files = new ArrayList<>();
            Set<String> paths = new HashSet<>();
            for (int i = 0; i < a.length(); i++) {
                JSONObject f = a.getJSONObject(i);
                String path = f.getString("path");
                String sha = f.getString("sha256");
                long size = f.getLong("size");
                if (!safePath(path)) throw new IOException("Unsafe path " + path);
                if (!paths.add(path)) throw new IOException("Path listed twice: " + path);
                if (!SHA256.matcher(sha).matches()) throw new IOException("Bad hash for " + path);
                if (size < 0 || size > MAX_FILE) throw new IOException("Bad size for " + path);
                files.add(new Entry(path, sha, size));
            }
            if (!paths.contains("index.html")) throw new IOException("No index.html in the bundle");
            return new UpdateManifest(version, build, nativeLevel, Collections.unmodifiableList(files));
        } catch (JSONException e) {
            throw new IOException("Bad bundle.json: " + e.getMessage(), e);
        }
    }

    /** What going from `from` (the running build) to this build takes. */
    Plan planFrom(UpdateManifest from) {
        Map<String, String> haveByHash = new HashMap<>();
        for (Entry f : from.files) haveByHash.put(f.sha256, f.path);
        Set<String> wanted = new HashSet<>();
        Set<String> queued = new HashSet<>();
        List<Entry> download = new ArrayList<>();
        Map<String, String> keep = new HashMap<>();
        long bytes = 0;
        for (Entry f : files) {
            wanted.add(f.path);
            String have = haveByHash.get(f.sha256);
            if (have != null) {
                keep.put(f.path, have);
            } else {
                download.add(f);
                // Two paths with the same content are downloaded once.
                if (queued.add(f.sha256)) bytes += f.size;
            }
        }
        List<String> remove = new ArrayList<>();
        for (Entry f : from.files) if (!wanted.contains(f.path)) remove.add(f.path);
        return new Plan(download, keep, remove, bytes);
    }

    static String sha256(byte[] bytes) {
        try {
            return hex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String hex(byte[] bytes) {
        StringBuilder s = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) s.append(String.format("%02x", b & 0xff));
        return s.toString();
    }

    /** True if sig is the release key's signature of data (openssl dgst -sha256 -sign). */
    static boolean verify(byte[] data, byte[] sig, PublicKey key) {
        String alg;
        switch (key.getAlgorithm()) {
            case "RSA":
                alg = "SHA256withRSA";
                break;
            case "EC":
                alg = "SHA256withECDSA";
                break;
            case "DSA":
                alg = "SHA256withDSA";
                break;
            default:
                return false;
        }
        try {
            Signature s = Signature.getInstance(alg);
            s.initVerify(key);
            s.update(data);
            return s.verify(sig);
        } catch (GeneralSecurityException | RuntimeException e) {
            return false;
        }
    }
}
