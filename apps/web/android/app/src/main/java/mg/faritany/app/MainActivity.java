package mg.faritany.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Before Capacitor starts: drop downloaded builds after a new APK, roll back one that fails to start.
        WebUpdates.onLaunch(this);
        registerPlugin(UpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
