package mg.faritany.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import mg.faritany.app.lan.LanPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Before Capacitor starts: drop downloaded builds after a new APK, roll back one that fails to start.
        WebUpdates.onLaunch(this);
        // The app's own plugins (in-app updates, games on two devices, saving and sharing records) must be registered before the bridge starts.
        registerPlugin(UpdaterPlugin.class);
        registerPlugin(LanPlugin.class);
        registerPlugin(DevicePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
