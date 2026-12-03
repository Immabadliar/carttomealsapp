import Foundation
import ExpoModulesCore
import Vision
import ImageIO
import CryptoKit
import UniformTypeIdentifiers

public class CartVisionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CartVision")
    AsyncFunction("crop") { (uri: String, x: Double, y: Double, width: Double, height: Double) -> String in
      guard let url = URL(string: uri), url.isFileURL,
            let source = CGImageSourceCreateWithURL(url as CFURL, nil),
            let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
              kCGImageSourceCreateThumbnailFromImageAlways: true,
              kCGImageSourceCreateThumbnailWithTransform: true,
              kCGImageSourceThumbnailMaxPixelSize: 1200
            ] as CFDictionary),
            let crop = image.cropping(to: CGRect(x: x * Double(image.width), y: (1-y-height) * Double(image.height),
              width: width * Double(image.width), height: height * Double(image.height)).integral) else {
        throw Exception(name: "CropUnavailable", description: "The source photo is still available.")
      }
      let file = url.deletingLastPathComponent().appendingPathComponent("cartmenu-capture-crop-\(UUID().uuidString).jpg")
      guard let destination = CGImageDestinationCreateWithURL(file as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else {
        throw Exception(name: "CropUnavailable", description: "The source photo is still available.")
      }
      CGImageDestinationAddImage(destination, crop, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
      guard CGImageDestinationFinalize(destination) else {
        throw Exception(name: "CropUnavailable", description: "The source photo is still available.")
      }
      return file.absoluteString
    }
    AsyncFunction("scan") { (uri: String) -> [String: Any] in
      guard let url = URL(string: uri), url.isFileURL,
            let source = CGImageSourceCreateWithURL(url as CFURL, nil),
            let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
              kCGImageSourceCreateThumbnailFromImageAlways: true,
              kCGImageSourceCreateThumbnailWithTransform: true,
              kCGImageSourceThumbnailMaxPixelSize: 2000
            ] as CFDictionary) else {
        throw Exception(name: "InvalidImage", description: "Choose a readable photo from this iPhone.")
      }
      let data = try Data(contentsOf: url, options: .mappedIfSafe)
      let hash = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
      let text = VNRecognizeTextRequest()
      text.recognitionLevel = .accurate
      text.usesLanguageCorrection = true
      try VNImageRequestHandler(cgImage: image).perform([text])
      let lines = (text.results ?? []).sorted { a, b in
        if abs(a.boundingBox.midY - b.boundingBox.midY) < 0.008 {
          return a.boundingBox.minX < b.boundingBox.minX
        }
        return a.boundingBox.midY > b.boundingBox.midY
      }.compactMap { $0.topCandidates(1).first?.string }
      // Classify both the frame and overlapping tiles. Tile sightings never imply a count.
      let regions: [CGRect] = [.init(x:0,y:0,width:1,height:1),
        .init(x:0,y:0,width:0.58,height:0.58), .init(x:0.42,y:0,width:0.58,height:0.58),
        .init(x:0,y:0.42,width:0.58,height:0.58), .init(x:0.42,y:0.42,width:0.58,height:0.58),
        .init(x:0.22,y:0.22,width:0.56,height:0.56)]
      var observations: [[String: Any]] = []
      for (index, region) in regions.enumerated() {
        let request = VNClassifyImageRequest()
        request.regionOfInterest = region
        do {
          try VNImageRequestHandler(cgImage: image).perform([request])
          for (rank, observation) in (request.results ?? []).prefix(4).enumerated() {
            if observation.confidence >= 0.42 {
              observations.append(["name":observation.identifier,"confidence":observation.confidence,"single":index == 0 && rank == 0,"bounds":[region.minX,region.minY,region.width,region.height]])
            }
          }
        } catch { continue }
      }
      return ["text":lines.joined(separator:"\n"),"visual":observations,"hash":hash]
    }
  }
}
