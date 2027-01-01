package com.albertcdroid.buddysend

import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import java.net.HttpURLConnection
import java.net.URL

/** Android 13 and older: a service with a notification, which Android leaves running when Buddy is left. */
class SendService : Service() {
  private val main = Handler(Looper.getMainLooper())
  private var worker: Thread? = null
  private val halt = Stop()

  override fun onBind(intent: Intent?): IBinder? = null

  // Everything about `worker` happens on the main thread, so a file handed over as it finishes isn't missed.
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val note = Uploads.notification(this)
    if (Build.VERSION.SDK_INT >= 29) startForeground(Uploads.NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    else startForeground(Uploads.NOTE, note)
    if (worker == null) work()
    return START_NOT_STICKY // closed by Android: Buddy carries on from what Google has when he's opened
  }

  private fun work() {
    val notes = getSystemService(NotificationManager::class.java)
    val awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "buddy:send")
    var shown = 0L
    worker = Thread({
      awake.acquire(6 * 60 * 60_000L)
      val ran = try {
        Uploads.carry(this, object : Carrier {
          override val patience = 40 // about 20 minutes without a connection
          override fun open(url: URL) = url.openConnection() as HttpURLConnection
        }, halt) {
          val now = SystemClock.elapsedRealtime()
          if (now - shown >= 1000) { shown = now; notes.notify(Uploads.NOTE, Uploads.notification(this)) }
        }
      } finally { if (awake.isHeld) awake.release() }
      main.post {
        worker = null
        if (ran == Ran.EMPTY && !Uploads.isEmpty(this)) work()
        else { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf() }
      }
    }, "buddy-send").also { it.start() }
  }

  override fun onDestroy() {
    Uploads.halt(halt)
    super.onDestroy()
  }
}
