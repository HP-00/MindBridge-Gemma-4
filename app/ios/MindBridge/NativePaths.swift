import Foundation
import Darwin.Mach
import AVFoundation

// React Native promise callback signatures, declared explicitly so SourceKit
// resolves them without needing <React/RCTBridgeModule.h> visible at index
// time. @convention(block) makes them ABI-compatible with ObjC blocks, which
// is what RCT_EXTERN_METHOD in NativePaths.m actually passes at runtime.
typealias ResolveBlock = @convention(block) (Any?) -> Void
typealias RejectBlock = @convention(block) (String?, String?, Error?) -> Void

@objc(NativePaths)
class NativePaths: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { return false }

  // Day 7 — held reference to AVAudioPlayer for demo audio playback.
  // Must be retained on the instance for the duration of playback;
  // a local-scoped player gets deallocated immediately + audio is silent.
  // Single-slot: starting a new playWav stops the prior playback first.
  private var audioPlayer: AVAudioPlayer?

  @objc func constantsToExport() -> [AnyHashable: Any] {
    let docs = FileManager.default
      .urls(for: .documentDirectory, in: .userDomainMask)
      .first?
      .path ?? ""
    return [
      "bundlePath": Bundle.main.resourcePath ?? "",
      "documentsPath": docs,
    ]
  }

  // Pre-warm: sequentially read every file under `directory` to populate iOS's
  // unified buffer cache before Cactus mmaps weights. Cactus's default lazy-mmap
  // behavior pages weights from flash per decode step, capping throughput at
  // ~0.1 tok/s on iPhone 14 Pro Max for a 2.25 GB INT4 model. Reading each file
  // end-to-end once forces the OS to cache them; subsequent mmap reads are
  // memory-backed, not disk-backed.
  @objc(prewarmFiles:extensions:resolver:rejecter:)
  func prewarmFiles(
    _ directory: NSString,
    extensions: NSArray,
    resolver: @escaping ResolveBlock,
    rejecter: @escaping RejectBlock
  ) {
    DispatchQueue.global(qos: .userInitiated).async {
      let startTime = Date()
      let ramBefore = Self.residentMemoryMb()
      let extSet = Set(extensions.compactMap { ($0 as? String)?.lowercased() })
      let dirPath = directory as String
      let fm = FileManager.default

      guard let enumerator = fm.enumerator(atPath: dirPath) else {
        rejecter("prewarm_error", "Could not enumerate \(dirPath)", nil)
        return
      }

      var fileCount: Int = 0
      var totalBytes: UInt64 = 0
      let bufferSize = 1 * 1024 * 1024  // 1 MB
      var buffer = [UInt8](repeating: 0, count: bufferSize)

      while let relativePath = enumerator.nextObject() as? String {
        if !extSet.isEmpty {
          let ext = (relativePath as NSString).pathExtension.lowercased()
          if !extSet.contains(ext) { continue }
        }
        let fullPath = (dirPath as NSString).appendingPathComponent(relativePath)

        var isDir: ObjCBool = false
        guard fm.fileExists(atPath: fullPath, isDirectory: &isDir),
              !isDir.boolValue else { continue }

        guard let fp = fopen(fullPath, "rb") else { continue }
        while true {
          let n = fread(&buffer, 1, bufferSize, fp)
          totalBytes += UInt64(n)
          if n < bufferSize { break }
        }
        fclose(fp)
        fileCount += 1
      }

      let elapsed = Date().timeIntervalSince(startTime)
      let ramAfter = Self.residentMemoryMb()
      let totalMb = Double(totalBytes) / (1024.0 * 1024.0)
      let throughput = elapsed > 0 ? totalMb / elapsed : 0

      resolver([
        "fileCount": fileCount,
        "totalBytes": NSNumber(value: totalBytes),
        "totalMb": totalMb,
        "elapsedMs": Int(elapsed * 1000),
        "mbPerSec": throughput,
        "ramBeforeMb": ramBefore,
        "ramAfterMb": ramAfter,
        "ramDeltaMb": ramAfter - ramBefore,
      ])
    }
  }

  // Phase 0 spike harness: dump per-batch JSON results to the app's
  // Documents directory so they can be AirDropped to a Mac for offline
  // review. Mirrors the userInitiated-queue + Promise-resolver pattern from
  // prewarmFiles. Files are small (< 1 MB typically), so no RAM tracking
  // needed. Returns {path, bytes} on success.
  @objc(writeFile:contents:resolver:rejecter:)
  func writeFile(
    _ filename: NSString,
    contents: NSString,
    resolver: @escaping ResolveBlock,
    rejecter: @escaping RejectBlock
  ) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let docsURL = FileManager.default
        .urls(for: .documentDirectory, in: .userDomainMask)
        .first else {
        rejecter("write_error", "Documents directory not available", nil)
        return
      }
      let docsPath = docsURL.path
      let fullPath = (docsPath as NSString).appendingPathComponent(filename as String)
      let str = contents as String
      do {
        try str.write(toFile: fullPath, atomically: true, encoding: .utf8)
        let bytes = str.utf8.count
        resolver([
          "path": fullPath,
          "bytes": bytes,
        ])
      } catch {
        rejecter(
          "write_error",
          "Failed to write \(filename as String): \(error.localizedDescription)",
          error
        )
      }
    }
  }

  // Read a WAV file's int16 PCM samples and return as a JS number[]. Used by
  // the Phase 0 audio probe (bundled fixtures via afconvert — 44-byte header)
  // AND the production path (live capture via react-native-audio-record
  // — 4096-byte reserved header). Walks the RIFF chunks dynamically to find
  // the "data" chunk offset rather than hardcoding it; the prior 44-byte
  // assumption silently corrupted live recordings by reading 4052 bytes of
  // header padding as ~2026 fake int16 samples before the real PCM, which
  // caused Cactus's USM encoder to emit "patient response is incomplete"
  // because the prefix garbage masked the speech onset.
  //
  // Format assumption: 16-bit PCM, little-endian, mono at 16 kHz (what both
  // fixture + capture pipelines produce). The fmt chunk is not validated —
  // mismatched format would produce garbled samples; caller's responsibility.
  @objc(readWavSamples:resolver:rejecter:)
  func readWavSamples(
    _ path: NSString,
    resolver: @escaping ResolveBlock,
    rejecter: @escaping RejectBlock
  ) {
    DispatchQueue.global(qos: .userInitiated).async {
      let url = URL(fileURLWithPath: path as String)
      do {
        let data = try Data(contentsOf: url)
        guard data.count > 12 else {
          rejecter(
            "read_error",
            "WAV file too small (\(data.count) bytes); expected >12 byte minimum",
            nil
          )
          return
        }
        // RIFF/WAVE markers: bytes 0-3 = "RIFF", bytes 8-11 = "WAVE"
        let riffMarker = String(data: data.subdata(in: 0..<4), encoding: .ascii) ?? ""
        let waveMarker = String(data: data.subdata(in: 8..<12), encoding: .ascii) ?? ""
        guard riffMarker == "RIFF" && waveMarker == "WAVE" else {
          rejecter(
            "read_error",
            "Not a valid RIFF/WAVE file (got '\(riffMarker)' / '\(waveMarker)')",
            nil
          )
          return
        }
        // Walk chunks from byte 12. Each header is 8 bytes: 4-byte ASCII
        // chunk ID + 4-byte little-endian UInt32 payload size. Chunks are
        // padded to even-byte length per the RIFF spec.
        var offset = 12
        var dataStart: Int?
        var dataEnd: Int?
        while offset + 8 <= data.count {
          let chunkId = String(data: data.subdata(in: offset..<offset+4), encoding: .ascii) ?? ""
          let chunkSize: UInt32 = data.subdata(in: offset+4..<offset+8).withUnsafeBytes {
            $0.load(as: UInt32.self)
          }
          let payloadStart = offset + 8
          let payloadEnd = payloadStart + Int(chunkSize)
          if chunkId == "data" {
            dataStart = payloadStart
            dataEnd = min(payloadEnd, data.count)
            break
          }
          // Advance to next chunk header; pad odd-sized chunks to even boundary
          offset = payloadEnd + (Int(chunkSize) & 1)
        }
        guard let start = dataStart, let end = dataEnd, end > start else {
          rejecter(
            "read_error",
            "WAV file missing 'data' chunk (walked \(data.count) bytes)",
            nil
          )
          return
        }
        let audioBytes = data.subdata(in: start..<end)
        let samples = audioBytes.withUnsafeBytes { ptr -> [Int16] in
          Array(ptr.bindMemory(to: Int16.self))
        }
        // Diagnostic: file size + data-chunk window + sample count. NSLog
        // surfaces in `xcrun simctl log stream` (default subsystem) so we
        // can confirm the chunk-walk found the right offset on each call.
        NSLog("[NativePaths.readWavSamples] file=%ld bytes, dataChunk=[%ld..%ld), samples=%ld", data.count, start, end, samples.count)
        // NSNumber array for the JS bridge (Cactus's `audio?: number[]`
        // accepts these as int16 sample values).
        let jsArray = samples.map { NSNumber(value: $0) }
        resolver(jsArray)
      } catch {
        rejecter(
          "read_error",
          "Failed to read WAV at \(path as String): \(error.localizedDescription)",
          error
        )
      }
    }
  }

  // Day 7 — Demo Mode audio playback via AVAudioPlayer. Optional;
  // DemoModeRunner falls through silently if this isn't bound. Plays
  // a bundled 16 kHz mono LINEAR16 WAV through the device speaker so
  // judges/viewers hear Lakshmi's voice during the demo. Single-slot:
  // a new playWav call stops the prior one before starting.
  //
  // AVAudioSession is configured `.playback` + `.mixWithOthers` so the
  // demo audio plays in iOS silent mode (the most common case during
  // judging or filming) and doesn't fight any background app audio.
  // Resolver returns `{durationMs}` so the JS caller can adjust the
  // demo's audio-playing phase duration if desired (not currently used
  // — DemoModeRunner uses a fixed AUDIO_PLAYING_MS).
  @objc(playWav:resolver:rejecter:)
  func playWav(
    _ path: NSString,
    resolver: @escaping ResolveBlock,
    rejecter: @escaping RejectBlock
  ) {
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let url = URL(fileURLWithPath: path as String)
      guard FileManager.default.fileExists(atPath: url.path) else {
        rejecter(
          "play_error",
          "WAV file not found at \(path as String)",
          nil
        )
        return
      }
      do {
        // AVAudioSession is iOS/tvOS/watchOS/visionOS only — silenced
        // on macOS so SourceKit's macOS-pass indexing doesn't warn.
        // On iOS (our actual build target) this configures the session
        // to play audio in silent mode + via the device speaker without
        // fighting any background app audio.
        #if os(iOS) || os(tvOS) || os(watchOS) || os(visionOS)
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(
          .playback,
          mode: .default,
          options: [.mixWithOthers]
        )
        try session.setActive(true)
        #endif

        let player = try AVAudioPlayer(contentsOf: url)
        player.prepareToPlay()
        let durationMs = Int(player.duration * 1000)

        DispatchQueue.main.async {
          self?.audioPlayer?.stop()
          self?.audioPlayer = player
          player.play()
          resolver(["durationMs": durationMs])
        }
      } catch {
        rejecter(
          "play_error",
          "Failed to play WAV at \(path as String): \(error.localizedDescription)",
          error
        )
      }
    }
  }

  // Day 7 — stop in-flight Demo Mode audio playback. Idempotent;
  // safe to call when nothing is playing. Called by DemoModeRunner
  // on × STOP, unmount cleanup, and Run-again restart.
  @objc(stopWav:rejecter:)
  func stopWav(
    _ resolver: @escaping ResolveBlock,
    rejecter: @escaping RejectBlock
  ) {
    DispatchQueue.main.async { [weak self] in
      self?.audioPlayer?.stop()
      self?.audioPlayer = nil
      resolver(nil)
    }
  }

  // phys_footprint matches what Cactus reports as ramUsageMb; lets us confirm
  // whether the pre-warm actually moved weights into resident physical memory.
  private static func residentMemoryMb() -> Double {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(
      MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size
    )
    let kerr = withUnsafeMutablePointer(to: &info) { ptr -> kern_return_t in
      ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { reboundPtr in
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), reboundPtr, &count)
      }
    }
    guard kerr == KERN_SUCCESS else { return 0 }
    return Double(info.phys_footprint) / (1024.0 * 1024.0)
  }
}
