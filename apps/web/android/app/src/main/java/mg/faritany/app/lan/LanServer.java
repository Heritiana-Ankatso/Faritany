package mg.faritany.app.lan;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The host's server for a game on two devices. On the local network (the same Wi-Fi, or
 * this phone's hotspot) it serves the web app's files, so that a phone without the app
 * plays in its browser, and it accepts WebSocket connections at /ws for the game's
 * messages. The game itself is decided by the host's app (see apps/web/src/net); this
 * server only passes messages. Plain Java, tested on a computer.
 */
public final class LanServer {
    /** The web app's files, by path ("/index.html"); null when there is no such file. */
    public interface Files {
        InputStream open(String path) throws IOException;
    }

    /** Connections and their messages. Called from each connection's own thread. */
    public interface Listener {
        void onOpen(String id, String remote);

        void onText(String id, String text);

        void onClose(String id);
    }

    /** The port tried first, so that a code shown twice stays the same; another one if it is taken. */
    public static final int PREFERRED_PORT = 8765;
    private static final int MAX_HEADERS = 16 * 1024;

    private static final Map<String, String> TYPES = new HashMap<>();

    static {
        TYPES.put("html", "text/html; charset=utf-8");
        TYPES.put("js", "text/javascript; charset=utf-8");
        TYPES.put("mjs", "text/javascript; charset=utf-8");
        TYPES.put("css", "text/css; charset=utf-8");
        TYPES.put("json", "application/json; charset=utf-8");
        TYPES.put("webmanifest", "application/manifest+json; charset=utf-8");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("png", "image/png");
        TYPES.put("ico", "image/x-icon");
        TYPES.put("wasm", "application/wasm");
        TYPES.put("txt", "text/plain; charset=utf-8");
        TYPES.put("woff2", "font/woff2");
    }

    private final Files files;
    private final Listener listener;
    private final String hostInfo;
    private final Map<String, WebSocket> sockets = new ConcurrentHashMap<>();
    private final AtomicInteger nextId = new AtomicInteger(1);
    private volatile ServerSocket server;

    /** `hostInfo` is the JSON served at /host.json (which app and protocol this host runs). */
    public LanServer(Files files, Listener listener, String hostInfo) {
        this.files = files;
        this.listener = listener;
        this.hostInfo = hostInfo;
    }

    /** Starts listening on every network of this device; returns the port. */
    public synchronized int start(int preferredPort) throws IOException {
        if (server != null) return server.getLocalPort();
        ServerSocket s = new ServerSocket();
        s.setReuseAddress(true);
        try {
            s.bind(new InetSocketAddress(preferredPort));
        } catch (IOException taken) {
            s.close();
            s = new ServerSocket();
            s.bind(new InetSocketAddress(0));
        }
        server = s;
        final ServerSocket listening = s;
        Thread accept = new Thread(() -> acceptLoop(listening), "faritany-lan-accept");
        accept.setDaemon(true);
        accept.start();
        return s.getLocalPort();
    }

    public int port() {
        ServerSocket s = server;
        return s == null ? -1 : s.getLocalPort();
    }

    /** Stops listening and closes every connection. */
    public synchronized void stop() {
        ServerSocket s = server;
        server = null;
        if (s != null) {
            try {
                s.close();
            } catch (IOException ignored) {
                // Closed anyway.
            }
        }
        for (WebSocket ws : sockets.values()) ws.close();
    }

    /** Sends a text message to connection `id`; false when it is gone. */
    public boolean send(String id, String text) {
        WebSocket ws = sockets.get(id);
        if (ws == null) return false;
        try {
            ws.sendText(text);
            return true;
        } catch (IOException e) {
            ws.close();
            return false;
        }
    }

    public void close(String id) {
        WebSocket ws = sockets.get(id);
        if (ws != null) ws.close();
    }

    private void acceptLoop(ServerSocket s) {
        while (!s.isClosed()) {
            final Socket socket;
            try {
                socket = s.accept();
            } catch (IOException e) {
                return; // stopped
            }
            Thread t = new Thread(() -> serve(socket), "faritany-lan-conn");
            t.setDaemon(true);
            t.start();
        }
    }

    private void serve(Socket socket) {
        try {
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(15_000); // a request must arrive soon
            InputStream in = new BufferedInputStream(socket.getInputStream());
            OutputStream out = socket.getOutputStream();
            Request req = Request.read(in);
            if (req == null) {
                socket.close();
                return;
            }
            if ("/ws".equals(req.path) && "websocket".equalsIgnoreCase(req.header("upgrade"))) {
                upgrade(socket, in, out, req);
            } else {
                respond(out, req);
                socket.close();
            }
        } catch (IOException e) {
            try {
                socket.close();
            } catch (IOException ignored) {
                // Nothing to do.
            }
        }
    }

    private void upgrade(Socket socket, InputStream in, OutputStream out, Request req) throws IOException {
        String key = req.header("sec-websocket-key");
        if (!"GET".equals(req.method) || key == null || !"13".equals(req.header("sec-websocket-version"))) {
            status(out, 400, "Bad Request", "text/plain; charset=utf-8", "Bad WebSocket request".getBytes(StandardCharsets.UTF_8), true);
            socket.close();
            return;
        }
        String head = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            + "Sec-WebSocket-Accept: " + WebSocket.acceptKey(key) + "\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.flush();
        socket.setSoTimeout(0); // the game's own pings (protocol.ts) find dead connections
        String id = "c" + nextId.getAndIncrement();
        WebSocket ws = new WebSocket(socket, in, out, false);
        sockets.put(id, ws);
        listener.onOpen(id, String.valueOf(socket.getInetAddress().getHostAddress()));
        ws.run(new WebSocket.Handler() {
            @Override
            public void onText(WebSocket w, String text) {
                listener.onText(id, text);
            }

            @Override
            public void onClose(WebSocket w) {
                sockets.remove(id);
                listener.onClose(id);
            }
        });
    }

    private void respond(OutputStream out, Request req) throws IOException {
        boolean head = "HEAD".equals(req.method);
        if (!"GET".equals(req.method) && !head) {
            status(out, 405, "Method Not Allowed", "text/plain; charset=utf-8", "Method not allowed".getBytes(StandardCharsets.UTF_8), head);
            return;
        }
        if ("/host.json".equals(req.path)) {
            status(out, 200, "OK", TYPES.get("json"), hostInfo.getBytes(StandardCharsets.UTF_8), head);
            return;
        }
        String path = safePath(req.path);
        InputStream file = path == null ? null : files.open(path);
        if (file == null) {
            status(out, 404, "Not Found", "text/plain; charset=utf-8", "Not found".getBytes(StandardCharsets.UTF_8), head);
            return;
        }
        byte[] body;
        try {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[16 * 1024];
            for (int n; (n = file.read(chunk)) > 0; ) buf.write(chunk, 0, n);
            body = buf.toByteArray();
        } finally {
            file.close();
        }
        int dot = path.lastIndexOf('.');
        String type = TYPES.get(dot < 0 ? "" : path.substring(dot + 1).toLowerCase(Locale.ROOT));
        status(out, 200, "OK", type == null ? "application/octet-stream" : type, body, head);
    }

    /** The file a request path names, or null for one that tries to leave the web app's folder. */
    static String safePath(String path) {
        if (path == null || !path.startsWith("/")) return null;
        if (path.equals("/")) return "/index.html";
        if (path.contains("\\") || path.contains("\0")) return null;
        for (String part : path.split("/")) {
            if (part.equals("..") || part.equals(".")) return null;
        }
        if (path.endsWith("/")) path += "index.html";
        return path;
    }

    private static void status(OutputStream out, int code, String reason, String type, byte[] body, boolean head) throws IOException {
        String h = "HTTP/1.1 " + code + " " + reason + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
            + "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
        out.write(h.getBytes(StandardCharsets.US_ASCII));
        if (!head) out.write(body);
        out.flush();
    }

    /** An HTTP request's first line and headers. */
    static final class Request {
        String method;
        String path;
        final Map<String, String> headers = new HashMap<>();

        String header(String name) {
            return headers.get(name);
        }

        static Request read(InputStream in) throws IOException {
            String line = readLine(in);
            if (line == null) return null;
            String[] parts = line.split(" ");
            if (parts.length != 3 || !parts[2].startsWith("HTTP/1.")) return null;
            Request r = new Request();
            r.method = parts[0];
            String target = parts[1];
            int q = target.indexOf('?');
            if (q >= 0) target = target.substring(0, q);
            int f = target.indexOf('#');
            if (f >= 0) target = target.substring(0, f);
            try {
                r.path = URLDecoder.decode(target.replace("+", "%2B"), "UTF-8");
            } catch (IllegalArgumentException e) {
                return null;
            }
            int size = line.length();
            for (String h; (h = readLine(in)) != null && !h.isEmpty(); ) {
                size += h.length();
                if (size > MAX_HEADERS) return null;
                int colon = h.indexOf(':');
                if (colon > 0) r.headers.put(h.substring(0, colon).trim().toLowerCase(Locale.ROOT), h.substring(colon + 1).trim());
            }
            return r;
        }

        /** One CRLF-ended line of ASCII; null at the end of the stream. */
        static String readLine(InputStream in) throws IOException {
            StringBuilder sb = new StringBuilder();
            while (true) {
                int b = in.read();
                if (b < 0) return sb.length() == 0 ? null : sb.toString();
                if (b == '\n') break;
                if (b != '\r') sb.append((char) b);
                if (sb.length() > MAX_HEADERS) throw new SocketException("line too long");
            }
            return sb.toString();
        }
    }
}
