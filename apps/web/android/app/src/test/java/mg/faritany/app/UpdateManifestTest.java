package mg.faritany.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.Collections;
import org.junit.Test;

public class UpdateManifestTest {

    private static final String A = repeat('a'), B = repeat('b'), C = repeat('c'), D = repeat('d');

    private static String repeat(char ch) {
        return String.join("", Collections.nCopies(64, String.valueOf(ch)));
    }

    private static String file(String path, String sha, long size) {
        return "{\"path\":\"" + path + "\",\"sha256\":\"" + sha + "\",\"size\":" + size + "}";
    }

    private static byte[] json(String version, int nativeLevel, String... files) {
        return ("{\"format\":1,\"version\":\"" + version + "\",\"build\":\"x\",\"native\":" + nativeLevel
                + ",\"files\":[" + String.join(",", files) + "]}").getBytes(StandardCharsets.UTF_8);
    }

    @Test
    public void downloadsOnlyChangedFilesAndListsObsoleteOnes() throws IOException {
        UpdateManifest from = UpdateManifest.parse(json("0.2.0", 1,
            file("index.html", A, 10), file("assets/index-old.js", B, 100), file("assets/engine.wasm", C, 1000)));
        UpdateManifest to = UpdateManifest.parse(json("0.3.0", 1,
            file("index.html", D, 11), file("assets/index-new.js", B, 100), file("assets/engine.wasm", C, 1000)));
        UpdateManifest.Plan p = to.planFrom(from);
        assertEquals(1, p.download.size());
        assertEquals("index.html", p.download.get(0).path);
        assertEquals(11, p.bytes);
        // Same content under a new name is copied, not downloaded.
        assertEquals("assets/index-old.js", p.keep.get("assets/index-new.js"));
        assertEquals("assets/engine.wasm", p.keep.get("assets/engine.wasm"));
        assertEquals(Collections.singletonList("assets/index-old.js"), p.remove);
    }

    @Test
    public void sameContentTwiceIsDownloadedOnce() throws IOException {
        UpdateManifest from = UpdateManifest.parse(json("0.2.0", 1, file("index.html", A, 10)));
        UpdateManifest to = UpdateManifest.parse(json("0.3.0", 1, file("index.html", B, 10), file("copy.html", B, 10)));
        UpdateManifest.Plan p = to.planFrom(from);
        assertEquals(2, p.download.size());
        assertEquals(10, p.bytes);
    }

    @Test
    public void refusesPathsOutsideTheBundle() {
        for (String bad : new String[] {"../x", "a/../../x", "/etc/passwd", ".hidden", "a//b", "a\\\\b", "bundle.json", ""}) {
            assertFalse(bad, UpdateManifest.safePath(bad));
            try {
                UpdateManifest.parse(json("0.3.0", 1, file("index.html", A, 1), file(bad, B, 1)));
                fail("accepted " + bad);
            } catch (IOException expected) {
                // ok
            }
        }
        assertTrue(UpdateManifest.safePath("assets/index-C2vRnvN6.js"));
        assertTrue(UpdateManifest.safePath("manifest.webmanifest"));
    }

    @Test
    public void refusesBadManifests() {
        String[] bad = {
            "{}",
            new String(json("0.3.0", 0, file("index.html", A, 1)), StandardCharsets.UTF_8),
            new String(json("0.3.0", 1, file("other.html", A, 1)), StandardCharsets.UTF_8),
            new String(json("0.3.0", 1, file("index.html", "xyz", 1)), StandardCharsets.UTF_8),
            new String(json("0.3.0", 1, file("index.html", A, 1), file("index.html", B, 1)), StandardCharsets.UTF_8),
            "{\"format\":2,\"version\":\"0.3.0\",\"native\":1,\"files\":[" + file("index.html", A, 1) + "]}",
        };
        for (String s : bad) {
            try {
                UpdateManifest.parse(s.getBytes(StandardCharsets.UTF_8));
                fail("accepted " + s);
            } catch (IOException expected) {
                // ok
            }
        }
    }

    @Test
    public void checksTheReleaseSignature() throws Exception {
        byte[] data = json("0.3.0", 1, file("index.html", A, 1));
        for (String alg : new String[] {"RSA", "EC"}) {
            KeyPair key = KeyPairGenerator.getInstance(alg).generateKeyPair();
            Signature s = Signature.getInstance(alg.equals("RSA") ? "SHA256withRSA" : "SHA256withECDSA");
            s.initSign(key.getPrivate());
            s.update(data);
            byte[] sig = s.sign();
            assertTrue(UpdateManifest.verify(data, sig, key.getPublic()));
            byte[] changed = data.clone();
            changed[changed.length - 3] ^= 1;
            assertFalse(UpdateManifest.verify(changed, sig, key.getPublic()));
            KeyPair other = KeyPairGenerator.getInstance(alg).generateKeyPair();
            assertFalse(UpdateManifest.verify(data, sig, other.getPublic()));
        }
    }

    @Test
    public void hashesLikeSha256sum() {
        assertEquals("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", UpdateManifest.sha256(new byte[0]));
    }
}
