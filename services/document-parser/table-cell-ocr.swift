import Foundation
import Vision
import AppKit
let filename = CommandLine.arguments[1]
let data = FileHandle.standardInput.readDataToEndOfFile()
let cells = try JSONSerialization.jsonObject(with: data) as! [[String: Any]]
let image = NSImage(contentsOfFile: filename)!
var rect = CGRect(origin: .zero, size: image.size)
let cg = image.cgImage(forProposedRect: &rect, context: nil, hints: nil)!
var output: [[String: Any]] = []
for cell in cells {
    let b = cell["bbox"] as! [Double]
    let box = CGRect(x:b[0]*Double(cg.width), y:b[1]*Double(cg.height), width:(b[2]-b[0])*Double(cg.width), height:(b[3]-b[1])*Double(cg.height)).insetBy(dx:-1,dy:-1).intersection(CGRect(x:0,y:0,width:cg.width,height:cg.height))
    guard let cropped = cg.cropping(to:box), let ctx = CGContext(data:nil,width:cropped.width*4,height:cropped.height*4,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue) else { continue }
    ctx.interpolationQuality = .high
    ctx.draw(cropped,in:CGRect(x:0,y:0,width:ctx.width,height:ctx.height))
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    do {
        try VNImageRequestHandler(cgImage:ctx.makeImage()!).perform([request])
        let best=(request.results ?? []).compactMap{$0.topCandidates(1).first}
        output.append(["row":cell["row"]!,"column":cell["column"]!,"text":best.map{$0.string}.joined(separator:" "),"confidence":best.map{$0.confidence}.min() ?? 0])
    } catch { output.append(["row":cell["row"]!,"column":cell["column"]!,"text":"","confidence":0]) }
}
print(String(data:try JSONSerialization.data(withJSONObject:output),encoding:.utf8)!)
