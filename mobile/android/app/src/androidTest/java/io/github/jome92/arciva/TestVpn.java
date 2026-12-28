package io.github.jome92.arciva;

import android.content.Intent;
import android.net.VpnService;
import android.os.ParcelFileDescriptor;
import java.io.IOException;

/**
 * A VPN only for the app. Java, as this runs in a process of its own, without the classes of Kotlin:
 * the build leaves them out of the tests because the app has them.
 */
public class TestVpn extends VpnService {
    static final String OFF = "off";
    private ParcelFileDescriptor tunnel;

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        try {
            if (intent.getBooleanExtra(OFF, false)) {
                if (tunnel != null) tunnel.close();
                tunnel = null;
                stopSelf();
            } else {
                // Addresses that nobody has, so that nothing else changes.
                tunnel = new Builder()
                        .addAddress("192.0.2.1", 32)
                        .addRoute("203.0.113.0", 24)
                        .addAllowedApplication("io.github.jome92.arciva")
                        .setMetered(false)
                        .establish();
                if (tunnel == null) throw new IllegalStateException("Android has refused the VPN");
            }
        } catch (IOException | android.content.pm.PackageManager.NameNotFoundException error) {
            throw new IllegalStateException(error);
        }
        return START_NOT_STICKY;
    }
}
