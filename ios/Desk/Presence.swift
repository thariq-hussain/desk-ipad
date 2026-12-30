import AVFoundation
import Vision
import UIKit

// Is someone there? Front camera, about two looks a second, face detection on this device. Off unless you switch it on.
// No frame is stored or sent anywhere: each one is looked at for a face and dropped.
final class Presence: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    var onChange: ((Bool) -> Void)?
    var onAccess: (() -> Void)?
    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "desk.presence")
    private var lastFace = Date.distantPast
    private var lastLook = Date.distantPast
    private var present: Bool? = nil
    private let request = VNDetectFaceRectanglesRequest()

    func start() {
        AVCaptureDevice.requestAccess(for: .video) { ok in
            DispatchQueue.main.async { self.onAccess?() }
            guard ok else { return }                       // not allowed: presence then comes from touch and the Mac only
            self.queue.async { if self.session.inputs.isEmpty { self.configure() }; if !self.session.isRunning { self.session.startRunning() } }
        }
    }

    func stop() { queue.async { if self.session.isRunning { self.session.stopRunning() } } }

    private func configure() {
        session.beginConfiguration()
        session.sessionPreset = .low
        guard let cam = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
              let input = try? AVCaptureDeviceInput(device: cam), session.canAddInput(input) else { session.commitConfiguration(); return }
        session.addInput(input)
        let out = AVCaptureVideoDataOutput()
        out.alwaysDiscardsLateVideoFrames = true
        out.setSampleBufferDelegate(self, queue: queue)
        if session.canAddOutput(out) { session.addOutput(out) }
        try? cam.lockForConfiguration(); cam.activeVideoMinFrameDuration = CMTime(value: 1, timescale: 5); cam.unlockForConfiguration()
        session.commitConfiguration()
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
        let now = Date()
        guard now.timeIntervalSince(lastLook) > 0.5, let px = CMSampleBufferGetImageBuffer(sample) else { return }   // ~2 looks a second
        lastLook = now
        let handler = VNImageRequestHandler(cvPixelBuffer: px, orientation: .leftMirrored)
        try? handler.perform([request])
        if let faces = request.results, !faces.isEmpty { lastFace = now }
        let here = now.timeIntervalSince(lastFace) < 45                                   // stays on while you look away for a moment
        if here != present { present = here; DispatchQueue.main.async { self.onChange?(here) } }
    }
}
