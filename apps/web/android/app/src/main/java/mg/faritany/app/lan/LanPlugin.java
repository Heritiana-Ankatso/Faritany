package mg.faritany.app.lan;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.AssetManager;
import android.net.Uri;
import android.view.WindowManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import mg.faritany.app.ServedBuild;
import org.json.JSONObject;

/**
 * Games on two devices, for the web app (apps/web/src/net/lan.ts).
 *
 * Host: startHost() serves the web app and a WebSocket on the local network; "host" events
 * report each connection (open, text, close), and hostSend() answers it.
 * Guest in the app: connect() opens a WebSocket to a host; "client" events report it.
 * Join links: a faritany://host:port/join?key=... link that opened the app is kept for
 * takeJoinLink() and reported as a "joinLink" event.
 */
@CapacitorPlugin(name = "Lan")
public class LanPlugin extends Plugin {
    private LanServer server;
    private WebSocket client;
    /** Numbers the guest's connections, so that events from an old one are told apart. */
    private int clientSerial;
    private String pendingLink;

    // ------------------------------------------------------------ host

    @PluginMethod
    public void startHost(PluginCall call) {
        try {
            synchronized (this) {
                if (server == null) {
                    final AssetManager assets = getContext().getAssets();
                    final Context context = getContext().getApplicationContext();
                    // The guest gets the build this app shows: an in-app update if there is one.
                    LanServer.Files files = new BuildFiles(() -> ServedBuild.folder(context), path -> openAsset(assets, path));
                    server = new LanServer(files, new LanServer.Listener() {
                        @Override
                        public void onOpen(String id, String remote) {
                            notifyListeners("host", new JSObject().put("kind", "open").put("id", id).put("remote", remote));
                        }

                        @Override
                        public void onText(String id, String text) {
                            notifyListeners("host", new JSObject().put("kind", "text").put("id", id).put("text", text));
                        }

                        @Override
                        public void onClose(String id) {
                            notifyListeners("host", new JSObject().put("kind", "close").put("id", id));
                        }
                    }, hostInfo());
                }
            }
            int port = server.start(LanServer.PREFERRED_PORT);
            keepScreenOn(true);
            call.resolve(new JSObject().put("port", port).put("addresses", addresses()));
        } catch (IOException e) {
            call.reject("Could not start the server: " + e.getMessage());
        }
    }

    @PluginMethod
    public void addresses(PluginCall call) {
        call.resolve(new JSObject().put("addresses", addresses()));
    }

    @PluginMethod
    public void stopHost(PluginCall call) {
        synchronized (this) {
            if (server != null) server.stop();
            server = null;
        }
        keepScreenOn(false);
        call.resolve();
    }

    @PluginMethod
    public void hostSend(PluginCall call) {
        LanServer s = server;
        String id = call.getString("id");
        String text = call.getString("text");
        boolean sent = s != null && id != null && text != null && s.send(id, text);
        call.resolve(new JSObject().put("sent", sent));
    }

    @PluginMethod
    public void hostClose(PluginCall call) {
        LanServer s = server;
        String id = call.getString("id");
        if (s != null && id != null) s.close(id);
        call.resolve();
    }

    // ------------------------------------------------------------ guest

    @PluginMethod
    public void connect(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null) {
            call.reject("No address");
            return;
        }
        disconnectClient();
        final int serial;
        synchronized (this) {
            serial = ++clientSerial;
        }
        Thread t = new Thread(() -> {
            final WebSocket ws;
            try {
                ws = LanClient.connect(url, 6000);
            } catch (IOException e) {
                call.reject("Could not reach the host: " + e.getMessage());
                return;
            }
            synchronized (LanPlugin.this) {
                if (serial != clientSerial) { // replaced meanwhile
                    ws.close();
                    call.reject("Replaced by a newer connection");
                    return;
                }
                client = ws;
            }
            call.resolve(new JSObject().put("conn", serial));
            ws.run(new WebSocket.Handler() {
                @Override
                public void onText(WebSocket w, String text) {
                    notifyListeners("client", new JSObject().put("kind", "text").put("conn", serial).put("text", text));
                }

                @Override
                public void onClose(WebSocket w) {
                    synchronized (LanPlugin.this) {
                        if (client == w) client = null;
                    }
                    notifyListeners("client", new JSObject().put("kind", "close").put("conn", serial));
                }
            });
        }, "faritany-lan-client");
        t.setDaemon(true);
        t.start();
    }

    @PluginMethod
    public void clientSend(PluginCall call) {
        WebSocket ws = client;
        String text = call.getString("text");
        boolean sent = false;
        if (ws != null && text != null) {
            try {
                ws.sendText(text);
                sent = true;
            } catch (IOException e) {
                ws.close();
            }
        }
        call.resolve(new JSObject().put("sent", sent));
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        disconnectClient();
        call.resolve();
    }

    private void disconnectClient() {
        WebSocket ws;
        synchronized (this) {
            ws = client;
            client = null;
        }
        if (ws != null) ws.close();
    }

    // ------------------------------------------------------------ join links

    @PluginMethod
    public void takeJoinLink(PluginCall call) {
        String link;
        synchronized (this) {
            link = pendingLink;
            pendingLink = null;
        }
        JSObject r = new JSObject();
        r.put("url", link == null ? JSONObject.NULL : link);
        call.resolve(r);
    }

    /** A join link that started the app (handleOnNewIntent sees only those that come later). */
    @Override
    public void load() {
        Intent intent = getActivity().getIntent();
        Uri data = intent == null ? null : intent.getData();
        if (data != null && "faritany".equals(data.getScheme())) {
            synchronized (this) {
                pendingLink = data.toString();
            }
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !"faritany".equals(data.getScheme())) return;
        String link = data.toString();
        synchronized (this) {
            pendingLink = link;
        }
        notifyListeners("joinLink", new JSObject().put("url", link), false);
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (this) {
            if (server != null) server.stop();
            server = null;
        }
        disconnectClient();
    }

    // ------------------------------------------------------------ helpers

    private static InputStream openAsset(AssetManager assets, String path) throws IOException {
        try {
            return assets.open("public" + path); // Capacitor copies the web app to assets/public
        } catch (FileNotFoundException e) {
            return null;
        }
    }

    private String hostInfo() {
        String version = "";
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            version = info.versionName == null ? "" : info.versionName;
        } catch (Exception ignored) {
            // Unknown version.
        }
        try {
            return new JSONObject().put("app", "faritany").put("package", getContext().getPackageName()).put("version", version).toString();
        } catch (Exception e) {
            return "{\"app\":\"faritany\"}";
        }
    }

    private static JSArray addresses() {
        JSArray list = new JSArray();
        for (NetAddresses.Address a : NetAddresses.list()) list.put(new JSObject().put("name", a.name).put("ip", a.ip));
        return list;
    }

    private void keepScreenOn(final boolean on) {
        if (getActivity() == null) return;
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }
}
