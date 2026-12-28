package io.github.jome92.arciva;

import android.app.Activity;
import android.content.Intent;
import android.net.VpnService;
import android.os.Bundle;

/** Only an app that somebody sees may start its service. */
public class TestVpnSwitch extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // Without a question to the user, as the test has allowed it.
        if (VpnService.prepare(this) != null) throw new IllegalStateException("Android wants to ask first");
        startService(new Intent(this, TestVpn.class)
                .putExtra(TestVpn.OFF, getIntent().getBooleanExtra(TestVpn.OFF, false)));
        finish();
    }
}
