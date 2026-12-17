import AVFoundation
import SwiftUI

/// The camera, reading QR codes until one belongs to Musync.
struct Scanner: UIViewControllerRepresentable {
    let onFound: (ServerLink) -> Void
    func makeUIViewController(context: Context) -> ScannerController { ScannerController(onFound: onFound) }
    func updateUIViewController(_ controller: ScannerController, context: Context) {}
}

final class ScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let onFound: (ServerLink) -> Void
    private let capture = AVCaptureSession()
    private var preview: AVCaptureVideoPreviewLayer?
    private var isDone = false

    init(onFound: @escaping (ServerLink) -> Void) { self.onFound = onFound; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let output = AVCaptureMetadataOutput()
        guard let camera = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: camera), capture.canAddInput(input), capture.canAddOutput(output) else { return }
        capture.addInput(input)
        capture.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]
        let layer = AVCaptureVideoPreviewLayer(session: capture)
        layer.videoGravity = .resizeAspectFill
        view.layer.addSublayer(layer)
        preview = layer
        let capture = capture
        DispatchQueue.global(qos: .userInitiated).async { capture.startRunning() }
    }

    override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); preview?.frame = view.bounds }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        let capture = capture
        DispatchQueue.global(qos: .userInitiated).async { capture.stopRunning() }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard !isDone, let text = (objects.first as? AVMetadataMachineReadableCodeObject)?.stringValue, let link = ServerLink(text), link.code != nil else { return }
        isDone = true
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        onFound(link)
    }
}

struct ScannerSheet: View {
    let onFound: (ServerLink) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var isAllowed: Bool?

    var body: some View {
        NavigationStack {
            Group {
                if AVCaptureDevice.default(for: .video) == nil {
                    ContentUnavailableView("No camera", systemImage: "camera", description: Text("Type your server’s address instead."))
                } else if isAllowed == false {
                    ContentUnavailableView {
                        Label("Camera is off for Musync", systemImage: "camera")
                    } description: {
                        Text("Allow it in Settings to scan the code, or type your server’s address instead.")
                    } actions: {
                        Button("Open Settings") { openURL(URL(string: UIApplication.openSettingsURLString)!) }
                    }
                } else if isAllowed == true {
                    Scanner(onFound: onFound).ignoresSafeArea(edges: .bottom).overlay(alignment: .bottom) {
                        Text("On your computer, open Musync, then Settings, then Connect a phone.")
                            .font(.callout).multilineTextAlignment(.center).padding(16)
                            .background(.black.opacity(0.75), in: .rect(cornerRadius: 14)).padding(24)
                    }
                }
            }
            .navigationTitle("Scan code").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .task { if AVCaptureDevice.default(for: .video) != nil { isAllowed = await AVCaptureDevice.requestAccess(for: .video) } }
        }
    }
}
