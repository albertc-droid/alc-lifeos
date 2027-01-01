package com.albertcdroid.buddysend

import android.app.NotificationManager
import android.app.job.JobParameters
import android.app.job.JobService
import android.net.Network
import android.os.SystemClock
import androidx.annotation.RequiresApi
import java.net.HttpURLConnection
import java.net.URL

/**
 * Android 14 and newer: a "user-initiated data transfer". Android keeps it going with Buddy in the background or closed,
 * without the time limits other background work has, and starts it again when the connection is back.
 */
@RequiresApi(34)
class SendJobService : JobService() {
  private var halt: Stop? = null
  @Volatile private var network: Network? = null

  override fun onStartJob(params: JobParameters): Boolean {
    val stop = Stop()
    halt = stop
    network = params.network
    // Android wants it within 10 seconds.
    setNotification(params, Uploads.NOTE, Uploads.notification(this), JOB_END_NOTIFICATION_POLICY_REMOVE)
    val notes = getSystemService(NotificationManager::class.java)
    var shown = 0L
    Thread({
      val ran = Uploads.carry(this, object : Carrier {
        override val patience = 6
        override fun open(url: URL) = (network?.openConnection(url) ?: url.openConnection()) as HttpURLConnection
      }, stop) {
        val now = SystemClock.elapsedRealtime()
        if (now - shown >= 1000 && !stop.now) { shown = now; notes.notify(Uploads.NOTE, Uploads.notification(this)) }
      }
      // After onStopJob the answer has been given there.
      if (ran != Ran.HALTED) jobFinished(params, ran == Ran.LATER)
    }, "buddy-send").start()
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    halt?.let { Uploads.halt(it) }
    return !Uploads.isEmpty(this)
  }

  /** From Wi-Fi to mobile data, or back: go on over the new one. */
  override fun onNetworkChanged(params: JobParameters) {
    val before = network
    network = params.network
    // Also called when only something about the same network changed: then the request under way is fine.
    if (before != params.network) Uploads.cutRequest()
  }
}
