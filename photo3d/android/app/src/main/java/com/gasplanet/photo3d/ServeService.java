package com.gasplanet.photo3d;

import android.app.*;
import android.content.Intent;
import android.os.IBinder;
import android.util.Log;
import java.io.IOException;

/** Keeps the little server alive while the browser is in front. */
public class ServeService extends Service {
    static LocalServer server;

    /** Started from the activity too, so the page is there before the browser asks. */
    static synchronized boolean start(android.content.Context c) {
        if (server != null) return true;
        android.content.res.AssetManager a = c.getApplicationContext().getAssets();
        try { server = new LocalServer(a::open); return true; } catch (IOException e) { Log.e("Photo3D", "server", e); return false; }
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("run", getString(R.string.app_name), NotificationManager.IMPORTANCE_MIN));
        startForeground(1, new Notification.Builder(this, "run").setSmallIcon(R.mipmap.ic_launcher).setContentTitle(getString(R.string.running)).build());
        start(this);
        return START_STICKY;
    }
    @Override public void onDestroy() { synchronized (ServeService.class) { if (server != null) server.stop(); server = null; } }
    @Override public IBinder onBind(Intent i) { return null; }
}
