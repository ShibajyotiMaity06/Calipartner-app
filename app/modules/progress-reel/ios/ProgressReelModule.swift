import ExpoModulesCore
import AVFoundation
import UIKit
import ImageIO

private enum ReelError: Error { case invalidPhoto, encoding }
private let width = 720
private let height = 1280

public final class ProgressReelModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ProgressReel")
    AsyncFunction("encode") { (uris: [String], dates: [String], duration: Int) async throws -> String in
      guard !uris.isEmpty, uris.count == dates.count, [500, 1000].contains(duration),
            let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
            let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
      else { throw ReelError.invalidPhoto }
      let root = docs.appendingPathComponent("progress-photos").resolvingSymlinksInPath().path + "/"
      let files = try uris.map { uri -> URL in
        let parsed = URL(string: uri) ?? URL(fileURLWithPath: uri.replacingOccurrences(of: "file://", with: ""))
        let file = parsed.resolvingSymlinksInPath()
        guard file.isFileURL, file.path.hasPrefix(root) else { throw ReelError.invalidPhoto }
        return file
      }
      guard Set(files.map { $0.deletingLastPathComponent().path }).count == 1 else { throw ReelError.invalidPhoto }
      let output = cache.appendingPathComponent(UUID().uuidString + ".mp4")
      var activeWriter: AVAssetWriter?
      do {
        let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
        activeWriter = writer
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
          AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height
        ])
        let adapter = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input,
          sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
             kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height])
        guard writer.canAdd(input) else { throw ReelError.encoding }
        writer.add(input)
        guard writer.startWriting() else { throw ReelError.encoding }
        writer.startSession(atSourceTime: .zero)
        for i in files.indices {
          let deadline = Date().addingTimeInterval(30)
          while !input.isReadyForMoreMediaData {
            guard writer.status == .writing, Date() < deadline else { throw ReelError.encoding }
            try await Task.sleep(nanoseconds: 5_000_000)
          }
          try autoreleasepool {
            guard let pool = adapter.pixelBufferPool else { throw ReelError.encoding }
            let frame = try Self.render(files[i], dates[i], pool)
            guard adapter.append(frame, withPresentationTime: CMTime(value: Int64(i * duration), timescale: 1000))
            else { throw ReelError.encoding }
          }
        }
        writer.endSession(atSourceTime: CMTime(value: Int64(files.count * duration), timescale: 1000))
        input.markAsFinished()
        await writer.finishWriting()
        guard writer.status == .completed else { throw ReelError.encoding }
        return output.absoluteString
      } catch {
        if let activeWriter, activeWriter.status == .writing {
          activeWriter.cancelWriting()
        }
        try? FileManager.default.removeItem(at: output)
        throw error
      }
    }
  }

  private static func render(_ url: URL, _ date: String, _ pool: CVPixelBufferPool) throws -> CVPixelBuffer {
    var buffer: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess,
          let frame = buffer, let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: height
          ] as CFDictionary) else { throw ReelError.invalidPhoto }
    CVPixelBufferLockBaseAddress(frame, [])
    defer { CVPixelBufferUnlockBaseAddress(frame, []) }
    guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(frame), width: width, height: height,
       bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(frame), space: CGColorSpaceCreateDeviceRGB(),
       bitmapInfo: CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue)
    else { throw ReelError.encoding }
    let w = CGFloat(width), h = CGFloat(height)
    ctx.translateBy(x: 0, y: h)
    ctx.scaleBy(x: 1, y: -1)
    UIGraphicsPushContext(ctx)
    defer { UIGraphicsPopContext() }
    ctx.setFillColor(UIColor.black.cgColor)
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    let photo = UIImage(cgImage: cg)
    let scale = min(w / photo.size.width, h / photo.size.height)
    let size = CGSize(width: photo.size.width * scale, height: photo.size.height * scale)
    photo.draw(in: CGRect(x: (w-size.width)/2, y: (h-size.height)/2, width: size.width, height: size.height))
    let label = NSAttributedString(string: date, attributes: [.font: UIFont.boldSystemFont(ofSize: 42), .foregroundColor: UIColor.white])
    let textSize = label.size()
    let origin = CGPoint(x: (w-textSize.width)/2, y: (h-textSize.height)/2)
    UIColor.black.withAlphaComponent(0.76).setFill()
    UIBezierPath(roundedRect: CGRect(origin: origin, size: textSize).insetBy(dx: -24, dy: -14), cornerRadius: 20).fill()
    label.draw(at: origin)
    return frame
  }
}
