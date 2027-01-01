import ExpoModulesCore
import Foundation
import UIKit

/// Uploads the iPhone carries on with by itself (v1.69.0).
///
/// JavaScript stops a few seconds after Buddy leaves the screen, so an upload it sends stops too. A "background"
/// URLSession is run by iOS instead: it takes a request and a file on disk and sends it while Buddy is suspended, or
/// after iOS has closed him. Only swiping Buddy away in the app switcher cancels it.
///
/// This part only sends one file (or the rest of one) to one address and says how it went. Everything else (Google,
/// what is waiting, trying again) is in src/lib/handover.ts, which asks Google how much arrived rather than trusting
/// that it heard every event, because Buddy may not have been running when the upload ended.
public final class BuddyUploadModule: Module {
  /// Our own line for everything below. Without `.runOnQueue`, Expo runs a function on one line shared by all its
  /// modules, one at a time: with the fonts stuck in front, `running` never answered and uploads waited for ever (v1.69.2).
  private static let queue = DispatchQueue(label: "buddy.upload", qos: .userInitiated)

  public func definition() -> ModuleDefinition {
    Name("BuddyUpload")
    Events("onSent", "onEnd")

    OnCreate {
      PhoneUploads.shared.tell = { [weak self] name, body in self?.sendEvent(name, body) }
    }

    /// The uploads iOS is busy with right now, also ones started before Buddy was last closed.
    AsyncFunction("running") { (promise: Promise) in
      PhoneUploads.shared.running { promise.resolve($0) }
    }
    .runOnQueue(Self.queue)

    /// Hand over a file from byte `from` to its end.
    AsyncFunction("send") { (job: UploadJob) in
      try PhoneUploads.shared.send(job)
    }
    .runOnQueue(Self.queue)

    AsyncFunction("cancel") { (id: String, promise: Promise) in
      PhoneUploads.shared.cancel(id) { promise.resolve() }
    }
    .runOnQueue(Self.queue)

    /// Ask for a little more time (about half a minute) if Buddy is left while files are still being handed over.
    AsyncFunction("holdOn") { (on: Bool) in
      MainActor.assumeIsolated { PhoneUploads.shared.holdOn(on) }
    }
    .runOnQueue(.main)
  }
}

struct UploadJob: Record {
  @Field var id: String = ""
  @Field var url: String = ""
  @Field var file: String = ""
  @Field var mime: String = "application/octet-stream"
  @Field var from: Int = 0
  @Field var total: Int = 0
}

final class UploadRefused: GenericException<String> {
  override var reason: String { "The upload could not start: \(param)" }
}

/// When uploads end while Buddy is closed, iOS starts him in the background and calls this.
public final class BuddyUploadAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    // Expo waits for every subscriber to answer, so answer at once for sessions that aren't Buddy's.
    guard identifier == PhoneUploads.sessionId else {
      completionHandler()
      return
    }
    PhoneUploads.shared.wake(completionHandler)
  }
}

final class PhoneUploads: NSObject, URLSessionDataDelegate {
  static let shared = PhoneUploads()
  static let sessionId = "\(Bundle.main.bundleIdentifier ?? "buddy").upload"

  var tell: ((String, [String: Any?]) -> Void)?

  // Touched only on `calls`, the one-at-a-time queue the session reports on.
  private var answers: [Int: Data] = [:]
  private var lastTold: [Int: TimeInterval] = [:]
  // Touched only on the main queue.
  private var woken: [() -> Void] = []
  @MainActor private var extraTime: UIBackgroundTaskIdentifier = .invalid

  private let calls: OperationQueue = {
    let q = OperationQueue()
    q.maxConcurrentOperationCount = 1
    return q
  }()

  // Made on first use, and only once (two sessions with one name is a mistake to iOS), hence the lock.
  private let lock = NSLock()
  private var made: URLSession?
  private var session: URLSession {
    lock.lock()
    defer { lock.unlock() }
    if let made { return made }
    let config = URLSessionConfiguration.background(withIdentifier: Self.sessionId)
    config.isDiscretionary = false // now, not when the phone is charging on Wi-Fi
    config.sessionSendsLaunchEvents = true
    config.timeoutIntervalForResource = 6 * 24 * 60 * 60 // Google keeps an unfinished upload for a week
    config.urlCache = nil
    config.httpCookieStorage = nil
    let s = URLSession(configuration: config, delegate: self, delegateQueue: calls)
    made = s
    return s
  }

  // MARK: - Asked by JavaScript

  func send(_ job: UploadJob) throws {
    guard let url = URL(string: job.url), let file = URL(string: job.file), file.isFileURL else {
      throw UploadRefused("bad address")
    }
    // A background session throws an Objective-C exception (a crash) for a file it can't read: look first.
    guard FileManager.default.isReadableFile(atPath: file.path),
      let size = try FileManager.default.attributesOfItem(atPath: file.path)[.size] as? NSNumber,
      size.intValue == job.total, job.from >= 0, job.from < job.total
    else { throw UploadRefused("the file is missing or has changed") }

    let body = job.from == 0 ? file : try rest(of: file, from: job.from, id: job.id)
    var request = URLRequest(url: url)
    request.httpMethod = "PUT"
    request.setValue(job.mime, forHTTPHeaderField: "Content-Type")
    request.setValue("bytes \(job.from)-\(job.total - 1)/\(job.total)", forHTTPHeaderField: "Content-Range")
    let task = session.uploadTask(with: request, fromFile: body)
    // iOS keeps this with the task, so it is still known after Buddy was closed.
    task.taskDescription = "\(job.id)|\(job.from)|\(job.total)"
    task.resume()
    NSLog("[BuddyUpload] handed over %@ from %d of %d", job.id, job.from, job.total)
  }

  func running(_ done: @escaping ([[String: Any]]) -> Void) {
    session.getAllTasks { tasks in
      done(tasks.compactMap { task in
        guard task.state == .running || task.state == .suspended, let job = Self.job(task) else { return nil }
        return ["id": job.id, "sent": job.from + Int(task.countOfBytesSent), "total": job.total]
      })
    }
  }

  func cancel(_ id: String, _ done: @escaping () -> Void) {
    session.getAllTasks { tasks in
      for task in tasks where Self.job(task)?.id == id { task.cancel() }
      done()
    }
  }

  @MainActor
  func holdOn(_ on: Bool) {
    if on {
      guard extraTime == .invalid else { return }
      extraTime = UIApplication.shared.beginBackgroundTask(withName: "buddy.upload") { [weak self] in self?.holdOn(false) }
    } else if extraTime != .invalid {
      let ending = extraTime
      extraTime = .invalid
      UIApplication.shared.endBackgroundTask(ending)
    }
  }

  // MARK: - Started by iOS

  func wake(_ done: @escaping () -> Void) {
    DispatchQueue.main.async {
      self.woken.append(done)
      _ = self.session // picks the uploads up again; iOS then reports each one that ended
    }
  }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    DispatchQueue.main.async {
      let done = self.woken
      self.woken = []
      done.forEach { $0() }
    }
  }

  // MARK: - How it's going

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64, totalBytesSent: Int64,
    totalBytesExpectedToSend: Int64
  ) {
    guard let job = Self.job(task) else { return }
    let now = ProcessInfo.processInfo.systemUptime
    if now - (lastTold[task.taskIdentifier] ?? 0) < 0.3 && totalBytesSent < totalBytesExpectedToSend { return }
    lastTold[task.taskIdentifier] = now
    tell?("onSent", ["id": job.id, "sent": job.from + Int(totalBytesSent), "total": job.total])
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    var have = answers[dataTask.taskIdentifier] ?? Data()
    if have.count < 64 * 1024 { have.append(data) }
    answers[dataTask.taskIdentifier] = have
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    let answer = answers.removeValue(forKey: task.taskIdentifier) ?? Data()
    lastTold.removeValue(forKey: task.taskIdentifier)
    guard let job = Self.job(task) else { return }
    if job.from > 0 { try? FileManager.default.removeItem(at: Self.restFile(job.id, job.from)) }
    let status = error == nil ? (task.response as? HTTPURLResponse)?.statusCode ?? 0 : 0
    NSLog("[BuddyUpload] ended %@ with %d %@", job.id, status, error?.localizedDescription ?? "")
    tell?("onEnd", ["id": job.id, "status": status, "body": String(data: answer, encoding: .utf8) ?? ""])
  }

  // MARK: - Helpers

  private static func job(_ task: URLSessionTask) -> (id: String, from: Int, total: Int)? {
    guard let parts = task.taskDescription?.split(separator: "|"), parts.count == 3,
      let from = Int(parts[1]), let total = Int(parts[2])
    else { return nil }
    return (String(parts[0]), from, total)
  }

  private static var folder: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("BuddyUpload", isDirectory: true)
  }

  private static func restFile(_ id: String, _ from: Int) -> URL {
    folder.appendingPathComponent("\(id)-\(from).part")
  }

  /// A background upload can only send a whole file, so the part Google doesn't have yet becomes a file of its own.
  private func rest(of file: URL, from: Int, id: String) throws -> URL {
    let files = FileManager.default
    try files.createDirectory(at: Self.folder, withIntermediateDirectories: true)
    // One left behind by an earlier try for the same upload.
    for old in try files.contentsOfDirectory(atPath: Self.folder.path) where old.hasPrefix("\(id)-") {
      try? files.removeItem(at: Self.folder.appendingPathComponent(old))
    }
    let out = Self.restFile(id, from)
    guard files.createFile(atPath: out.path, contents: nil) else { throw UploadRefused("no room for a copy") }
    do {
      let input = try FileHandle(forReadingFrom: file)
      defer { try? input.close() }
      let output = try FileHandle(forWritingTo: out)
      defer { try? output.close() }
      try input.seek(toOffset: UInt64(from))
      var more = true
      while more {
        more = try autoreleasepool {
          guard let piece = try input.read(upToCount: 4 * 1024 * 1024), !piece.isEmpty else { return false }
          try output.write(contentsOf: piece)
          return true
        }
      }
    } catch {
      try? files.removeItem(at: out)
      throw error
    }
    return out
  }
}
