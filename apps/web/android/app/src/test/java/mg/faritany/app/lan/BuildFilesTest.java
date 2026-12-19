package mg.faritany.app.lan;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** A guest phone gets the build the host shows: a downloaded update, or the APK's own files. */
public class BuildFilesTest {
    private Path root;
    private File update;
    private File active;
    private BuildFiles files;

    @Before
    public void make() throws IOException {
        root = Files.createTempDirectory("builds");
        update = root.resolve("v0.3.1").toFile();
        write(new File(update, "index.html"), "new build");
        write(new File(update, "assets/app.js"), "new script");
        write(root.resolve("secret.txt").toFile(), "outside");
        files = new BuildFiles(() -> active, path ->
            path.equals("/index.html") || path.equals("/only-in-apk.js")
                ? new ByteArrayInputStream(("apk " + path).getBytes(StandardCharsets.UTF_8))
                : null);
    }

    @After
    public void clean() throws IOException {
        try (var walk = Files.walk(root)) {
            walk.sorted((a, b) -> b.compareTo(a)).forEach(p -> p.toFile().delete());
        }
    }

    private static void write(File f, String text) throws IOException {
        f.getParentFile().mkdirs();
        Files.write(f.toPath(), text.getBytes(StandardCharsets.UTF_8));
    }

    private String read(String path) throws IOException {
        try (InputStream in = files.open(path)) {
            return in == null ? null : new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @Test
    public void servesTheApkFilesWithoutAnUpdate() throws IOException {
        active = null;
        assertEquals("apk /index.html", read("/index.html"));
        assertNull(read("/assets/app.js"));
    }

    @Test
    public void servesTheDownloadedBuildOnceInUse() throws IOException {
        active = update;
        assertEquals("new build", read("/index.html"));
        assertEquals("new script", read("/assets/app.js"));
        // A downloaded build is complete: nothing is mixed in from the APK.
        assertNull(read("/only-in-apk.js"));
        assertNull(read("/assets"));
    }

    @Test
    public void staysInsideTheBuild() throws IOException {
        active = update;
        assertNull(read("/../secret.txt"));
        assertNull(read("relative.html"));
        try {
            Files.createSymbolicLink(update.toPath().resolve("link.txt"), root.resolve("secret.txt"));
        } catch (UnsupportedOperationException | IOException e) {
            return; // no symbolic links on this file system
        }
        assertNull(read("/link.txt"));
    }

    @Test
    public void followsAnUpdateOrRollbackWhileHosting() throws IOException {
        LanServer server = new LanServer(files, new LanServer.Listener() {
            @Override
            public void onOpen(String id, String remote) {}

            @Override
            public void onText(String id, String text) {}

            @Override
            public void onClose(String id) {}
        }, "{}");
        int port = server.start(0);
        try {
            active = null;
            assertEquals("apk /index.html", body(port, "/?join=ABCD"));
            active = update; // the host took an in-app update
            assertEquals("new build", body(port, "/?join=ABCD"));
            active = null; // and it was rolled back
            assertEquals("apk /index.html", body(port, "/"));
        } finally {
            server.stop();
        }
    }

    private static String body(int port, String path) throws IOException {
        try (Socket s = new Socket("127.0.0.1", port)) {
            s.getOutputStream().write(("GET " + path + " HTTP/1.1\r\nHost: x\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            InputStream in = s.getInputStream();
            for (int n; (n = in.read(b)) > 0; ) all.write(b, 0, n);
            String text = new String(all.toByteArray(), StandardCharsets.UTF_8);
            return text.substring(text.indexOf("\r\n\r\n") + 4);
        }
    }
}
