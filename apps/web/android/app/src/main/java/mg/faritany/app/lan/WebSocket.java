package mg.faritany.app.lan;

import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;

/**
 * One WebSocket connection (RFC 6455), text messages only: enough for the game's small
 * JSON messages. The server side reads masked frames and writes plain ones; the client
 * side does the opposite. Plain Java, so that it is tested on a computer (see the tests).
 */
public final class WebSocket {
    /** What a connection tells its owner. Called from the connection's own thread. */
    public interface Handler {
        void onText(WebSocket ws, String text);

        void onClose(WebSocket ws);
    }

    static final int CONTINUATION = 0, TEXT = 1, BINARY = 2, CLOSE = 8, PING = 9, PONG = 10;
    /** The longest message accepted; game messages are a few kilobytes at most. */
    static final int MAX_MESSAGE = 1 << 20;
    private static final String GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final Socket socket;
    private final InputStream in;
    private final OutputStream out;
    /** True on the client side: frames sent are masked, frames received are not. */
    private final boolean client;
    private volatile boolean closed;

    WebSocket(Socket socket, InputStream in, OutputStream out, boolean client) {
        this.socket = socket;
        this.in = in;
        this.out = out;
        this.client = client;
    }

    /** The Sec-WebSocket-Accept value for a client's Sec-WebSocket-Key. */
    public static String acceptKey(String key) {
        try {
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            byte[] digest = sha1.digest((key.trim() + GUID).getBytes(StandardCharsets.US_ASCII));
            return base64(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Standard Base64 (java.util.Base64 needs Android 8; the app runs on Android 7 too). */
    static String base64(byte[] data) {
        final String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        StringBuilder sb = new StringBuilder((data.length + 2) / 3 * 4);
        for (int i = 0; i < data.length; i += 3) {
            int n = (data[i] & 0xFF) << 16;
            if (i + 1 < data.length) n |= (data[i + 1] & 0xFF) << 8;
            if (i + 2 < data.length) n |= data[i + 2] & 0xFF;
            sb.append(abc.charAt((n >>> 18) & 63)).append(abc.charAt((n >>> 12) & 63));
            sb.append(i + 1 < data.length ? abc.charAt((n >>> 6) & 63) : '=');
            sb.append(i + 2 < data.length ? abc.charAt(n & 63) : '=');
        }
        return sb.toString();
    }

    static String newKey() {
        byte[] b = new byte[16];
        RANDOM.nextBytes(b);
        return base64(b);
    }

    public boolean isOpen() {
        return !closed;
    }

    public void sendText(String text) throws IOException {
        send(TEXT, text.getBytes(StandardCharsets.UTF_8));
    }

    /** Closes politely (a close frame), then the socket. Safe to call more than once. */
    public void close() {
        if (closed) return;
        try {
            send(CLOSE, new byte[] { 0x03, (byte) 0xE8 }); // 1000, normal closure
        } catch (IOException ignored) {
            // Already gone.
        }
        shut();
    }

    private void shut() {
        closed = true;
        try {
            socket.close();
        } catch (IOException ignored) {
            // Nothing to do.
        }
    }

    private void send(int opcode, byte[] payload) throws IOException {
        if (closed) throw new IOException("closed");
        ByteArrayOutputStream frame = new ByteArrayOutputStream(payload.length + 14);
        frame.write(0x80 | opcode);
        int maskBit = client ? 0x80 : 0;
        if (payload.length < 126) {
            frame.write(maskBit | payload.length);
        } else if (payload.length < 65536) {
            frame.write(maskBit | 126);
            frame.write(payload.length >>> 8);
            frame.write(payload.length);
        } else {
            frame.write(maskBit | 127);
            long n = payload.length;
            for (int s = 56; s >= 0; s -= 8) frame.write((int) (n >>> s));
        }
        if (client) {
            byte[] mask = new byte[4];
            RANDOM.nextBytes(mask);
            frame.write(mask, 0, 4);
            byte[] masked = payload.clone();
            for (int i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];
            frame.write(masked, 0, masked.length);
        } else {
            frame.write(payload, 0, payload.length);
        }
        synchronized (out) {
            out.write(frame.toByteArray());
            out.flush();
        }
    }

    /**
     * Reads messages until the connection ends, handing each text message to the handler;
     * answers pings and close frames itself. Returns when the connection is closed.
     */
    public void run(Handler handler) {
        ByteArrayOutputStream message = new ByteArrayOutputStream();
        boolean inMessage = false;
        boolean binary = false;
        try {
            while (!closed) {
                int b0 = readByte();
                int b1 = readByte();
                boolean fin = (b0 & 0x80) != 0;
                int opcode = b0 & 0x0F;
                boolean masked = (b1 & 0x80) != 0;
                if ((b0 & 0x70) != 0 || masked == client) break; // reserved bits, or wrong side masking
                long len = b1 & 0x7F;
                if (len == 126) len = (readByte() << 8) | readByte();
                else if (len == 127) {
                    len = 0;
                    for (int k = 0; k < 8; k++) len = (len << 8) | readByte();
                }
                if (len < 0 || len > MAX_MESSAGE) break;
                byte[] mask = new byte[4];
                if (masked) readFully(mask);
                byte[] payload = new byte[(int) len];
                readFully(payload);
                if (masked) for (int i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];

                if (opcode >= 8) { // control frames
                    if (!fin || len > 125) break;
                    if (opcode == PING) send(PONG, payload);
                    else if (opcode == CLOSE) {
                        try {
                            send(CLOSE, payload.length >= 2 ? new byte[] { payload[0], payload[1] } : new byte[0]);
                        } catch (IOException ignored) {
                            // The other side may already have gone.
                        }
                        break;
                    }
                    continue;
                }
                if (opcode == TEXT || opcode == BINARY) {
                    if (inMessage) break; // a new message inside an unfinished one
                    message.reset();
                    inMessage = true;
                    binary = opcode == BINARY; // binary messages are read and dropped
                } else if (opcode != CONTINUATION || !inMessage) {
                    break;
                }
                if (message.size() + payload.length > MAX_MESSAGE) break;
                if (!binary) message.write(payload, 0, payload.length);
                if (fin) {
                    if (!binary) handler.onText(this, new String(message.toByteArray(), StandardCharsets.UTF_8));
                    message.reset();
                    inMessage = false;
                }
            }
        } catch (IOException ignored) {
            // The connection broke: treated as closed.
        } finally {
            shut();
            handler.onClose(this);
        }
    }

    private int readByte() throws IOException {
        int b = in.read();
        if (b < 0) throw new EOFException();
        return b;
    }

    private void readFully(byte[] b) throws IOException {
        int off = 0;
        while (off < b.length) {
            int n = in.read(b, off, b.length - off);
            if (n < 0) throw new EOFException();
            off += n;
        }
    }
}
