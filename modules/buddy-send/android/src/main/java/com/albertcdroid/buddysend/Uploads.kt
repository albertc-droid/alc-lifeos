package com.albertcdroid.buddysend

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.annotation.RequiresApi
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

internal const val TAG = "BuddySend"

/** One file on its way to Google. */
internal class Upload(val id: String, val url: String, val path: String, val mime: String, val from: Long, val total: Long) {
  @Volatile var sent = from
  /** Handed over in this run of the app, so `from` is still what Google has */
  var fresh = false
  fun toJson(): JSONObject = JSONObject().put("id", id).put("url", url).put("path", path).put("mime", mime).put("from", from).put("total", total)
}

/** What carries the queue: Android's upload job (14 and newer) or our service with a notification (13 and older). */
internal interface Carrier {
  fun open(url: URL): HttpURLConnection
  /** Tries in a row that may get nowhere before waiting for Android (or the user) to start it again */
  val patience: Int
}

internal enum class Ran { EMPTY, LATER, HALTED }

/**
 * The files waiting to go up, one after another, and whoever is carrying them. Written down, because Android may close
 * Buddy and carry on without him. Nobody has to hear how an upload ended: src/lib/handover.ts asks Google.
 */
internal object Uploads {
  private const val JOB = 7201
  const val NOTE = 7202
  private const val CHANNEL = "uploads"
  /** Online and on screen, and still nobody has started on the queue: Buddy sends the files himself */
  private const val LATE_MS = 60_000L

  /** Tells JavaScript, when it's there. */
  @Volatile var tell: ((String, Map<String, Any?>) -> Unit)? = null

  private val lock = Any()
  private var queue: LinkedHashMap<String, Upload>? = null
  /** Who is at it now (each run of `carry` is its own) */
  private var carrier: Any? = null
  /** Android has our job, and it isn't on its way out */
  private var scheduled = false
  private var current: Upload? = null
  private var currentStop: Stop? = null
  private var askedAt = 0L

  private fun store(c: Context) = File(c.noBackupFilesDir, "buddy-send.json")

  private fun items(c: Context): LinkedHashMap<String, Upload> = queue ?: LinkedHashMap<String, Upload>().also { q ->
    queue = q
    runCatching {
      val all = JSONArray(store(c).readText())
      for (i in 0 until all.length()) all.getJSONObject(i).let {
        q[it.getString("id")] = Upload(it.getString("id"), it.getString("url"), it.getString("path"), it.getString("mime"), it.getLong("from"), it.getLong("total"))
      }
    }
  }

  private fun onScreen(): Boolean {
    val me = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(me)
    return me.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }

  private fun save(c: Context) {
    val all = JSONArray()
    items(c).values.forEach { all.put(it.toJson()) }
    runCatching { store(c).writeText(all.toString()) }.onFailure { Log.w(TAG, "could not write the queue down", it) }
  }

  // ---- Asked by JavaScript ----

  fun send(c: Context, u: Upload) {
    u.fresh = true
    synchronized(lock) {
      if (current?.id == u.id) currentStop?.ask()
      items(c)[u.id] = u
      save(c)
    }
    Log.i(TAG, "handed over ${u.id} from ${u.from} of ${u.total}")
    if (!start(c, again = false)) {
      // Not on screen any more: it starts when Buddy is opened again. On screen and refused: Buddy does it himself.
      if (onScreen()) {
        drop(c, u.id)
        throw IllegalStateException("Android would not take the upload")
      }
    }
  }

  fun running(c: Context): List<Map<String, Any?>> {
    val late = synchronized(lock) {
      carrier == null && onScreen() && items(c).isNotEmpty() && SystemClock.elapsedRealtime() - askedAt > LATE_MS
    }
    if (late && online(c)) giveBack(c, "nobody started on it") else start(c, again = false)
    return synchronized(lock) { items(c).values.map { mapOf("id" to it.id, "sent" to it.sent.toDouble(), "total" to it.total.toDouble()) } }
  }

  fun cancel(c: Context, id: String) {
    synchronized(lock) {
      drop(c, id)
      if (current?.id == id) currentStop?.ask()
    }
  }

  /** Buddy is on screen: start now rather than when Android gets round to another try. */
  fun shown(c: Context) {
    if (!start(c, again = true) && onScreen()) giveBack(c, "Android would not take it")
  }

  private fun drop(c: Context, id: String) = synchronized(lock) { if (items(c).remove(id) != null) save(c) }

  /** Let Buddy send them himself. */
  private fun giveBack(c: Context, why: String) {
    val all = synchronized(lock) {
      if (carrier != null) return
      items(c).values.toList().also { items(c).clear(); save(c) }
    }
    if (all.isEmpty()) return
    Log.w(TAG, "giving ${all.size} back: $why")
    all.forEach { ended(it, Ended(0, "")) }
  }

  private fun ended(u: Upload, e: Ended) {
    Log.i(TAG, "ended ${u.id} with ${e.status}")
    tell?.invoke("onEnd", mapOf("id" to u.id, "status" to e.status, "body" to e.body))
  }

  // ---- Who carries them ----

  /** False = Android said no. `again`: a try that is waiting its turn starts over at once. */
  private fun start(c: Context, again: Boolean): Boolean = synchronized(lock) {
    if (carrier != null || items(c).isEmpty()) return true
    return try {
      if (Build.VERSION.SDK_INT >= 34) schedule(c, again)
      else {
        // Asked a moment ago and about to begin
        if (!again && askedAt != 0L && SystemClock.elapsedRealtime() - askedAt < 10_000) return true
        if (!onScreen()) return false
        val service = Intent(c, SendService::class.java)
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(service) else c.startService(service)
        askedAt = SystemClock.elapsedRealtime()
        true
      }
    } catch (e: Exception) {
      Log.w(TAG, "could not start", e)
      false
    }
  }

  @RequiresApi(34)
  private fun schedule(c: Context, again: Boolean): Boolean {
    val jobs = c.getSystemService(JobScheduler::class.java)
    // Scheduling it again replaces a job that waits for its next try, or one that has just finished.
    if (scheduled && !again && jobs.getPendingJob(JOB) != null) return true
    val left = items(c).values.sumOf { it.total - it.sent }
    val job = JobInfo.Builder(JOB, ComponentName(c, SendJobService::class.java))
      .setUserInitiated(true)
      .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
      .setEstimatedNetworkBytes(JobInfo.NETWORK_BYTES_UNKNOWN.toLong(), left)
      .build()
    val ok = jobs.schedule(job) == JobScheduler.RESULT_SUCCESS
    if (ok) { scheduled = true; askedAt = SystemClock.elapsedRealtime() } else Log.w(TAG, "the job was refused")
    return ok
  }

  private fun online(c: Context): Boolean {
    val net = c.getSystemService(ConnectivityManager::class.java)
    return net.getNetworkCapabilities(net.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
  }

  /** Send everything that's waiting. Blocks; `halt` stops it, and what's left stays in the queue. */
  fun carry(c: Context, by: Carrier, halt: Stop, progress: () -> Unit): Ran {
    val me = Any()
    synchronized(lock) {
      scheduled = true
      // One that was just told to stop may still be letting go.
      while (carrier != null) { if (halt.now) return Ran.HALTED; (lock as Object).wait(200) }
      carrier = me
    }
    val sender = Sender(by::open, by.patience)
    try {
      while (true) {
        val stop = Stop()
        val u = synchronized(lock) {
          if (halt.now) return Ran.HALTED
          // Let go of the queue under the same lock that hands a new file over, so none falls in between.
          val next = items(c).values.firstOrNull() ?: run { carrier = null; scheduled = false; return Ran.EMPTY }
          current = next
          currentStop = stop
          next
        }
        var told = 0L
        val e = try {
          sender.send(u.url, File(u.path), u.mime, u.from, u.total, !u.fresh, stop) { sent ->
            u.sent = sent
            val now = SystemClock.elapsedRealtime()
            if (now - told >= 300 || sent >= u.total) {
              told = now
              progress()
              tell?.invoke("onSent", mapOf("id" to u.id, "sent" to sent.toDouble(), "total" to u.total.toDouble()))
            }
          }
        } catch (_: Stopped) {
          u.fresh = false
          if (halt.now) return Ran.HALTED
          continue // only this one was cancelled, or handed over anew
        } catch (_: NoConnection) {
          u.fresh = false
          return Ran.LATER
        } catch (x: Exception) {
          Log.w(TAG, "could not send ${u.id}", x)
          Ended(0, "")
        }
        synchronized(lock) { if (items(c)[u.id] === u) drop(c, u.id) }
        ended(u, e)
      }
    } finally {
      synchronized(lock) {
        if (carrier === me) { carrier = null; askedAt = SystemClock.elapsedRealtime() }
        if (carrier == null) { current = null; currentStop = null }
      }
    }
  }

  fun halt(halt: Stop) { halt.ask(); synchronized(lock) { currentStop }?.ask() }

  fun cutRequest() { synchronized(lock) { currentStop }?.cut() }

  fun isEmpty(c: Context) = synchronized(lock) { items(c).isEmpty() }

  // ---- The notification Android asks for while it runs ----

  /** No file names: it also shows on the lock screen. */
  fun notification(c: Context): Notification {
    val (count, sent, total) = synchronized(lock) { items(c).values.let { Triple(it.size, it.sumOf { u -> u.sent }, it.sumOf { u -> u.total }) } }
    val b = if (Build.VERSION.SDK_INT >= 26) {
      c.getSystemService(NotificationManager::class.java)
        .createNotificationChannel(NotificationChannel(CHANNEL, "Uploads", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
      Notification.Builder(c, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(c)
    }
    val percent = if (total > 0) (sent * 100 / total).toInt() else 0
    b.setSmallIcon(android.R.drawable.stat_sys_upload)
      .setContentTitle("Sending to Google Drive")
      .setContentText("${if (count > 1) "$count files" else "1 file"}, $percent%")
      .setProgress(100, percent, false)
      .setColor(0xFFC2492A.toInt())
      .setOngoing(true)
      .setOnlyAlertOnce(true)
    c.packageManager.getLaunchIntentForPackage(c.packageName)?.let {
      b.setContentIntent(PendingIntent.getActivity(c, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }
    if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    return b.build()
  }
}
