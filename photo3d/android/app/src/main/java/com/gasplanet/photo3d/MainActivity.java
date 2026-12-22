package com.gasplanet.photo3d;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.widget.TextView;

/** Starts the server and opens the page. The button is for coming back to it. */
public class MainActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(R.layout.main);
        findViewById(R.id.open).setOnClickListener(v -> open());
        if (b == null) open();
    }

    private void open() {
        TextView msg = findViewById(R.id.msg);
        if (!ServeService.start(this)) { msg.setText(R.string.no_server); return; }
        startForegroundService(new Intent(this, ServeService.class));
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("http://localhost:" + LocalServer.PORT + "/")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { startActivity(new Intent(i).setPackage("com.oculus.browser")); msg.setText(R.string.about); }
        catch (ActivityNotFoundException e) {
            try { startActivity(i); } catch (ActivityNotFoundException e2) { msg.setText(R.string.no_browser); }
        }
    }
}
