import SwiftUI

// Desk: a full-screen shell for the page your Mac's helper serves. The interface lives on the Mac, so most changes
// need no reinstall. On first launch it asks for the Mac's address.
@main
struct DeskApp: App {
    @StateObject private var settings = Settings()
    var body: some Scene {
        WindowGroup {
            Group {
                if let url = settings.url, !settings.editing { DeskView(url: url, settings: settings).id(url) } else { SetupView(settings: settings) }
            }
            .statusBarHidden(true)
            .persistentSystemOverlays(.hidden)
            .preferredColorScheme(.dark)
        }
    }
}

final class Settings: ObservableObject {
    @Published var editing = false
    @Published private(set) var address = UserDefaults.standard.string(forKey: "address") ?? ""
    @Published private(set) var camera = UserDefaults.standard.bool(forKey: "camera")
    var url: URL? { Settings.url(from: address) }

    func save(address: String, camera: Bool) {
        UserDefaults.standard.set(address, forKey: "address"); UserDefaults.standard.set(camera, forKey: "camera")
        self.address = address; self.camera = camera; editing = false
    }
    // "my-mac.local", "my-mac.local:7420" or a full http address all work.
    static func url(from text: String) -> URL? {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines); guard !t.isEmpty else { return nil }
        guard var c = URLComponents(string: t.contains("://") ? t : "http://" + t), let host = c.host, !host.isEmpty, c.scheme == "http" || c.scheme == "https" else { return nil }
        if c.port == nil && c.scheme == "http" { c.port = 7420 }
        c.path = "/"; c.query = nil; c.fragment = nil
        return c.url
    }
}

struct SetupView: View {
    @ObservedObject var settings: Settings
    @State private var address = ""
    @State private var camera = false
    private let teal = Color(red: 0.235, green: 0.78, blue: 0.70)

    var body: some View {
        ZStack {
            Color(red: 0.043, green: 0.055, blue: 0.067).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    Text("Where is your Mac?").font(.system(size: 34, weight: .light))
                    Text("Start the helper on your Mac, then enter the Mac's name. You find it in System Settings > General > Sharing, and it ends in .local.").foregroundStyle(.secondary)
                    TextField("my-mac.local", text: $address)
                        .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL).submitLabel(.go).onSubmit(connect)
                        .font(.title3).padding(16).background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 16))
                    Toggle(isOn: $camera) {
                        Text("Wake when someone is there")
                        Text("Uses the front camera on this device only. Pictures are never kept or sent.").font(.footnote).foregroundStyle(.secondary)
                    }.tint(teal)
                    Button(action: connect) { Text("Connect").fontWeight(.semibold).frame(maxWidth: .infinity).padding(.vertical, 8) }
                        .buttonStyle(.borderedProminent).tint(teal).foregroundStyle(.black).disabled(Settings.url(from: address) == nil)
                    if settings.url != nil { Button("Cancel") { settings.editing = false }.frame(maxWidth: .infinity).tint(.secondary) }
                }
                .frame(maxWidth: 480).padding(28).frame(maxWidth: .infinity)
            }
        }
        .onAppear { address = settings.address; camera = settings.camera }
    }
    private func connect() { if Settings.url(from: address) != nil { settings.save(address: address, camera: camera) } }
}
