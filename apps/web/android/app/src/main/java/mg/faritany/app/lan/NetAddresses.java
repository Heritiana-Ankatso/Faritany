package mg.faritany.app.lan;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** This device's addresses that another phone on the same Wi-Fi or hotspot can reach. */
public final class NetAddresses {
    private NetAddresses() {}

    public static final class Address {
        public final String name;
        public final String ip;

        Address(String name, String ip) {
            this.name = name;
            this.ip = ip;
        }
    }

    /** IPv4 addresses, Wi-Fi and hotspot first; mobile data (which the other phone cannot reach) left out. */
    public static List<Address> list() {
        List<Address> out = new ArrayList<>();
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                String name = nif.getName() == null ? "" : nif.getName();
                if (isMobileData(name)) continue;
                for (InetAddress a : Collections.list(nif.getInetAddresses())) {
                    if (a instanceof Inet4Address && !a.isLoopbackAddress() && !a.isLinkLocalAddress()) {
                        out.add(new Address(name, a.getHostAddress()));
                    }
                }
            }
        } catch (SocketException | RuntimeException ignored) {
            // No network: no addresses.
        }
        Collections.sort(out, (x, y) -> rank(x.name) - rank(y.name));
        return out;
    }

    static boolean isMobileData(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        return n.startsWith("rmnet") || n.startsWith("ccmni") || n.startsWith("pdp") || n.startsWith("v4-rmnet") || n.startsWith("dummy");
    }

    /** Wi-Fi first, then this phone's own hotspot, then cable and anything else. */
    static int rank(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.startsWith("wlan")) return 0;
        if (n.startsWith("ap") || n.startsWith("swlan") || n.startsWith("softap")) return 1;
        if (n.startsWith("eth")) return 2;
        return 3;
    }
}
