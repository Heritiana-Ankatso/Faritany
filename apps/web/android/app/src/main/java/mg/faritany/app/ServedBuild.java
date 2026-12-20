package mg.faritany.app;

import android.content.Context;
import java.io.File;

/** For the two-device server (lan/): the downloaded web build the app shows, or null for the APK's own. */
public final class ServedBuild {
    private ServedBuild() {}

    public static File folder(Context c) {
        return WebUpdates.active(c);
    }
}
