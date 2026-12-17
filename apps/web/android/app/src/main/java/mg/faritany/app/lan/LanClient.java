package mg.faritany.app.lan;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;

/**
 * The guest's connection to a host's LanServer, when the guest plays in the app. (In a
 * browser the page's own WebSocket is used.) The app's WebView would refuse a plain ws://
 * connection from its https page, so the app connects here, in Java, instead.
 */
public final class LanClient {
    private LanClient() {}

    /** Connects to `url` (ws://host:port/ws) and returns the open connection; run() reads it. */
    public static WebSocket connect(String url, int timeoutMs) throws IOException {
        URI uri = URI.create(url);
        if (!"ws".equals(uri.getScheme()) || uri.getHost() == null) throw new IOException("not a ws:// address: " + url);
        int port = uri.getPort() < 0 ? 80 : uri.getPort();
        String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
        Socket socket = new Socket();
        try {
            socket.connect(new InetSocketAddress(uri.getHost(), port), timeoutMs);
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(timeoutMs);
            InputStream in = new BufferedInputStream(socket.getInputStream());
            OutputStream out = socket.getOutputStream();
            String key = WebSocket.newKey();
            String host = uri.getHost().contains(":") ? "[" + uri.getHost() + "]" : uri.getHost();
            String req = "GET " + path + " HTTP/1.1\r\nHost: " + host + ":" + port + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                + "Sec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n";
            out.write(req.getBytes(StandardCharsets.US_ASCII));
            out.flush();
            String status = LanServer.Request.readLine(in);
            if (status == null || !status.startsWith("HTTP/1.1 101")) throw new IOException("the host refused: " + status);
            String accept = null;
            for (String h; (h = LanServer.Request.readLine(in)) != null && !h.isEmpty(); ) {
                int colon = h.indexOf(':');
                if (colon > 0 && h.substring(0, colon).trim().equalsIgnoreCase("sec-websocket-accept")) accept = h.substring(colon + 1).trim();
            }
            if (!WebSocket.acceptKey(key).equals(accept)) throw new IOException("bad handshake");
            socket.setSoTimeout(0);
            return new WebSocket(socket, in, out, true);
        } catch (IOException | RuntimeException e) {
            socket.close();
            throw e instanceof IOException ? (IOException) e : new IOException(e);
        }
    }
}
