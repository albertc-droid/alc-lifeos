package com.albertcdroid.buddysend

import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** How it ended: the address's last answer, for src/lib/handover.ts to read. 0 = there was none. */
internal class Ended(val status: Int, val body: String)

/** Asked to stop (see [Stop]); what arrived stays at Google. */
internal class Stopped : Exception()

/** No connection for a good while; try again later from where Google is. */
internal class NoConnection : Exception()

/** Tells a running upload to stop, also in the middle of a wait or a request. */
internal class Stop {
  private val lock = Object()
  private var asked = false
  private var request: HttpURLConnection? = null

  val now: Boolean get() = synchronized(lock) { asked }

  fun ask() {
    val open = synchronized(lock) { asked = true; lock.notifyAll(); request }
    cut(open)
  }

  /** Drop the request under way (the phone changed networks); the upload carries on with a new one. */
  fun cut() = cut(synchronized(lock) { request })

  fun holding(connection: HttpURLConnection?) = synchronized(lock) { request = connection }

  fun sleep(ms: Long) = synchronized(lock) { if (!asked) lock.wait(ms) }

  // Closing a socket is network work, which Android forbids on the main thread.
  private fun cut(open: HttpURLConnection?) { open?.let { Thread { runCatching { it.disconnect() } }.start() } }
}

/**
 * Sends one file to Google's upload address, from byte `from` to its end, riding out dropped connections and Google's
 * hiccups. Google is always asked how much it has after anything went wrong. No Android in here, so it also runs (and
 * was tested) on a plain computer.
 */
internal class Sender(
  private val open: (URL) -> HttpURLConnection,
  /** How many tries in a row may get nowhere */
  private val patience: Int,
  private val waits: LongArray = longArrayOf(1000, 2000, 4000, 8000, 15_000, 30_000),
  private val stuckMs: Long = 2 * 60_000L
) {
  private class Answer(val status: Int, val range: String?, val body: String)

  fun send(
    address: String, file: File, mime: String, from: Long, total: Long,
    /** Used before, so ask first how much Google has */
    resume: Boolean, stop: Stop, onSent: (Long) -> Unit
  ): Ended {
    val url = URL(address)
    var at = from
    var best = from
    var ask = resume
    var misses = 0
    var last: Answer? = null

    fun missed() {
      // Google answered every time but won't take it: hand its answer back. No answer at all: it's the connection.
      if (++misses > patience) last?.let { throw Refused(Ended(it.status, it.body)) } ?: throw NoConnection()
      stop.sleep(waits[minOf(misses, waits.size) - 1])
      ask = true
    }

    try {
      while (true) {
        if (stop.now) throw Stopped()
        if (!file.isFile || file.length() != total) return Ended(0, "")
        val asking = ask
        val answer = try { put(url, file, mime, at, total, asking, stop, onSent) } catch (e: IOException) { null }
        if (stop.now) throw Stopped()
        last = answer
        if (answer == null) { missed(); continue }
        when {
          answer.status == 308 -> {
            val has = minOf(hasUpTo(answer.range), total)
            val further = has > best
            if (further) { best = has; misses = 0 }
            at = has
            onSent(has)
            ask = false
            // Nothing new got through, or it's all there but Google isn't done with it: a moment, then ask again.
            if ((!asking && !further) || has >= total) missed()
          }
          isBusy(answer) -> missed()
          else -> return Ended(answer.status, answer.body)
        }
      }
    } catch (e: Refused) {
      return e.ended
    }
  }

  private class Refused(val ended: Ended) : Exception()

  private fun put(url: URL, file: File, mime: String, at: Long, total: Long, asking: Boolean, stop: Stop, onSent: (Long) -> Unit): Answer {
    val c = open(url)
    var moved = System.nanoTime()
    val watch = Executors.newSingleThreadScheduledExecutor()
    try {
      stop.holding(c)
      c.requestMethod = "PUT"
      c.instanceFollowRedirects = false // 308 is Google's "I have this much", not a redirect
      c.useCaches = false
      c.connectTimeout = 30_000
      c.readTimeout = stuckMs.toInt()
      c.doOutput = true
      c.setRequestProperty("Content-Type", mime)
      c.setRequestProperty("Content-Range", if (asking) "bytes */$total" else "bytes $at-${total - 1}/$total")
      c.setFixedLengthStreamingMode(if (asking) 0L else total - at)
      // Writing has no time limit of its own: a connection that stopped moving is dropped.
      watch.scheduleWithFixedDelay({
        if (System.nanoTime() - moved > stuckMs * 1_000_000) runCatching { c.disconnect() }
      }, 5, 5, TimeUnit.SECONDS)
      c.outputStream.use { out ->
        if (!asking) RandomAccessFile(file, "r").use { input ->
          input.seek(at)
          val piece = ByteArray(64 * 1024)
          var sent = at
          while (sent < total) {
            if (stop.now) throw IOException("stopped")
            val n = input.read(piece, 0, minOf(piece.size.toLong(), total - sent).toInt())
            if (n < 0) throw IOException("the file got shorter")
            out.write(piece, 0, n)
            sent += n
            moved = System.nanoTime()
            onSent(sent)
          }
        }
      }
      val status = c.responseCode
      val body = (if (status >= 400) c.errorStream else c.inputStream)?.use { String(it.readBytes().let { b -> b.copyOf(minOf(b.size, 64 * 1024)) }) } ?: ""
      return Answer(status, c.getHeaderField("Range"), body)
    } finally {
      stop.holding(null)
      watch.shutdownNow()
      runCatching { c.disconnect() }
    }
  }

  companion object {
    private val RANGE = Regex("^bytes=0-(\\d+)$")

    /** "bytes=0-4194303" → 4194304; none = nothing yet */
    fun hasUpTo(range: String?): Long = RANGE.find(range?.trim() ?: "")?.groupValues?.get(1)?.toLongOrNull()?.plus(1) ?: 0

    private fun isBusy(a: Answer) =
      a.status >= 500 || a.status == 429 || a.status == 408 || (a.status == 403 && a.body.contains("rateLimit", ignoreCase = true))
  }
}
