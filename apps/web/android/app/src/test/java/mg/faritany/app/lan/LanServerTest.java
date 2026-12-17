package mg.faritany.app.lan;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** The host's server and the guest's client, on this computer (no Android needed). */
public class LanServerTest {
    private final Map<String, String> files = new HashMap<>();
    private final BlockingQueue<String> events = new LinkedBlockingQueue<>();
    private LanServer server;
    private int port;

    @Before
    public void start() throws IOException {
        files.put("/index.html", "<!doctype html><p>Faritany</p>");
        files.put("/assets/app.js", "console.log('é')");
        server = new LanServer(
            path -> files.containsKey(path) ? new ByteArrayInputStream(files.get(path).getBytes(StandardCharsets.UTF_8)) : null,
            new LanServer.Listener() {
                @Override
                public void onOpen(String id, String remote) {
                    events.add("open " + id);
                }

                @Override
                public void onText(String id, String text) {
                    events.add("text " + id + " " + text);
                }

                @Override
                public void onClose(String id) {
                    events.add("close " + id);
                }
            },
            "{\"app\":\"faritany\"}");
        port = server.start(0);
    }

    @After
    public void stop() {
        server.stop();
    }

    /** A plain HTTP/1.1 GET; returns the status line and the body. */
    private String[] get(String path) throws IOException {
        try (Socket s = new Socket("127.0.0.1", port)) {
            s.getOutputStream().write(("GET " + path + " HTTP/1.1\r\nHost: x\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            InputStream in = s.getInputStream();
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            for (int n; (n = in.read(b)) > 0; ) all.write(b, 0, n);
            String text = new String(all.toByteArray(), StandardCharsets.UTF_8);
            int split = text.indexOf("\r\n\r\n");
            return new String[] { text.substring(0, text.indexOf("\r\n")), text.substring(split + 4), text.substring(0, split) };
        }
    }

    @Test
    public void servesTheWebApp() throws IOException {
        String[] home = get("/?join=ABCD");
        assertEquals("HTTP/1.1 200 OK", home[0]);
        assertEquals("<!doctype html><p>Faritany</p>", home[1]);
        assertTrue(home[2].contains("Content-Type: text/html"));
        String[] js = get("/assets/app.js");
        assertEquals("console.log('é')", js[1]);
        assertTrue(js[2].contains("Content-Type: text/javascript"));
        assertTrue(js[2].contains("Content-Length: " + "console.log('é')".getBytes(StandardCharsets.UTF_8).length));
        assertEquals("{\"app\":\"faritany\"}", get("/host.json")[1]);
    }

    @Test
    public void refusesPathsOutsideTheApp() throws IOException {
        assertEquals("HTTP/1.1 404 Not Found", get("/missing.js")[0]);
        assertEquals("HTTP/1.1 404 Not Found", get("/assets/../../secret")[0]);
        assertEquals("HTTP/1.1 404 Not Found", get("/assets/%2e%2e/%2e%2e/secret")[0]);
        assertNull(LanServer.safePath("/a/../b"));
        assertNull(LanServer.safePath("/a\\b"));
        assertEquals("/index.html", LanServer.safePath("/"));
        assertEquals("/sub/index.html", LanServer.safePath("/sub/"));
    }

    @Test
    public void passesMessagesBothWays() throws Exception {
        WebSocket ws = LanClient.connect("ws://127.0.0.1:" + port + "/ws", 3000);
        BlockingQueue<String> received = new LinkedBlockingQueue<>();
        Thread reader = new Thread(() -> ws.run(new WebSocket.Handler() {
            @Override
            public void onText(WebSocket w, String text) {
                received.add(text);
            }

            @Override
            public void onClose(WebSocket w) {
                received.add("<closed>");
            }
        }));
        reader.start();
        assertEquals("open c1", events.poll(3, TimeUnit.SECONDS));
        ws.sendText("{\"t\":\"hello\",\"name\":\"Hérit\"}");
        assertEquals("text c1 {\"t\":\"hello\",\"name\":\"Hérit\"}", events.poll(3, TimeUnit.SECONDS));

        StringBuilder big = new StringBuilder();
        for (int i = 0; i < 20000; i++) big.append(i % 10); // longer than 65535 bytes needs the 8-byte length
        for (int i = 0; i < 4; i++) big.append(big);
        assertTrue(server.send("c1", "short"));
        assertTrue(server.send("c1", big.toString()));
        assertEquals("short", received.poll(3, TimeUnit.SECONDS));
        assertEquals(big.toString(), received.poll(3, TimeUnit.SECONDS));

        server.close("c1");
        assertEquals("<closed>", received.poll(3, TimeUnit.SECONDS));
        assertEquals("close c1", events.poll(3, TimeUnit.SECONDS));
        assertTrue(!server.send("c1", "gone"));
    }

    @Test
    public void answersPingsAndEndsOnClose() throws Exception {
        try (Socket s = new Socket("127.0.0.1", port)) {
            OutputStream out = s.getOutputStream();
            InputStream in = s.getInputStream();
            out.write(("GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                + "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            String status = LanServer.Request.readLine(in);
            assertEquals("HTTP/1.1 101 Switching Protocols", status);
            boolean accepted = false;
            for (String h; !(h = LanServer.Request.readLine(in)).isEmpty(); ) {
                // The example from RFC 6455, section 1.3.
                if (h.equals("Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=")) accepted = true;
            }
            assertTrue(accepted);
            // A masked ping with payload "hi"; the server must answer with an unmasked pong "hi".
            byte[] mask = { 1, 2, 3, 4 };
            out.write(new byte[] { (byte) 0x89, (byte) 0x82, 1, 2, 3, 4, (byte) ('h' ^ mask[0]), (byte) ('i' ^ mask[1]) });
            assertEquals(0x8A, in.read());
            assertEquals(2, in.read());
            assertEquals('h', in.read());
            assertEquals('i', in.read());
            // A text message in two fragments: "ab" + "c".
            out.write(new byte[] { 0x01, (byte) 0x82, 0, 0, 0, 0, 'a', 'b' });
            out.write(new byte[] { (byte) 0x80, (byte) 0x81, 0, 0, 0, 0, 'c' });
            assertEquals("open c1", events.poll(3, TimeUnit.SECONDS));
            assertEquals("text c1 abc", events.poll(3, TimeUnit.SECONDS));
            // An unmasked frame from a client is a protocol error: the server closes.
            out.write(new byte[] { (byte) 0x81, 0x01, 'x' });
            assertEquals("close c1", events.poll(3, TimeUnit.SECONDS));
        }
    }

    @Test
    public void base64MatchesTheStandard() {
        assertEquals("", WebSocket.base64(new byte[0]));
        assertEquals("Zg==", WebSocket.base64("f".getBytes(StandardCharsets.US_ASCII)));
        assertEquals("Zm8=", WebSocket.base64("fo".getBytes(StandardCharsets.US_ASCII)));
        assertEquals("Zm9vYmFy", WebSocket.base64("foobar".getBytes(StandardCharsets.US_ASCII)));
    }

    @Test
    public void ranksWifiBeforeOtherNetworks() {
        assertTrue(NetAddresses.rank("wlan0") < NetAddresses.rank("ap0"));
        assertTrue(NetAddresses.rank("swlan0") < NetAddresses.rank("eth0"));
        assertTrue(NetAddresses.isMobileData("rmnet_data0"));
        assertTrue(!NetAddresses.isMobileData("wlan0"));
    }
}
