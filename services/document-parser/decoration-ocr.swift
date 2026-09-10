import Foundation
import Vision
import AppKit
var output: [String: String] = [:]
for filename in CommandLine.arguments.dropFirst() {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    do {
        try VNImageRequestHandler(url: URL(fileURLWithPath: filename)).perform([request])
        output[filename] = (request.results ?? []).compactMap { observation in
            guard let text = observation.topCandidates(1).first, text.confidence >= 0.7 else { return nil }
            return text.string
        }.joined(separator: " ")
    } catch { output[filename] = "" }
}
let data = try JSONSerialization.data(withJSONObject: output)
print(String(data: data, encoding: .utf8)!)
