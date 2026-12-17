package mg.faritany.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import mg.faritany.app.lan.LanPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugin (games on two devices) must be registered before the bridge starts.
        registerPlugin(LanPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
