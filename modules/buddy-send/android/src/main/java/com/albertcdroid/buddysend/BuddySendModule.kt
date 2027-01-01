package com.albertcdroid.buddysend

import android.content.Context
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.File

class SendJob : Record {
  @Field var id: String = ""
  @Field var url: String = ""
  @Field var file: String = ""
  @Field var mime: String = "application/octet-stream"
  @Field var from: Double = 0.0
  @Field var total: Double = 0.0
}

internal class SendRefused(why: String) : CodedException("The upload could not start: $why")

/** Uploads Android carries on with by itself (v1.72.0). The same few calls as the iPhone's modules/buddy-upload. */
class BuddySendModule : Module() {
  /** Our own line: Expo's is shared by all its modules, and one stuck job there holds up the rest (v1.69.2). */
  private val line = CoroutineScope(SupervisorJob() + Dispatchers.IO)

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BuddySend")
    Events("onSent", "onEnd")

    OnCreate { Uploads.tell = { name, body -> runCatching { sendEvent(name, body) } } }
    OnDestroy { Uploads.tell = null; line.cancel() }

    OnActivityEntersForeground { val c = context; line.launch { Uploads.shown(c) } }

    AsyncFunction("running") { Uploads.running(context) }.runOnQueue(line)

    AsyncFunction("send") { job: SendJob ->
      val path = Uri.parse(job.file).path ?: throw SendRefused("bad address")
      val from = job.from.toLong()
      val total = job.total.toLong()
      val file = File(path)
      if (!file.isFile || file.length() != total || from < 0 || from >= total) throw SendRefused("the file is missing or has changed")
      Uploads.send(context, Upload(job.id, job.url, path, job.mime, from, total))
    }.runOnQueue(line)

    AsyncFunction("cancel") { id: String -> Uploads.cancel(context, id) }.runOnQueue(line)
  }
}
