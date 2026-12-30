import SwiftUI
import WebKit
import Network
import SafariServices
import AVFoundation

struct DeskView: UIViewRepresentable {
    let url: URL
    let settings: Settings
    func makeCoordinator() -> Coordinator { Coordinator(url: url, settings: settings) }
    func makeUIView(context: Context) -> WKWebView { context.coordinator.webView }
    func updateUIView(_ view: WKWebView, context: Context) {}
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) { coordinator.stop() }

    // The page can hold on to its message handler; this keeps that from holding on to everything else.
    private final class Relay: NSObject, WKScriptMessageHandler {
        weak var target: Coordinator?
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { target?.receive(m) }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let webView: WKWebView
        private let url: URL
        private let settings: Settings
        private let presence: Presence?
        private let monitor = NWPathMonitor()
        private var observers: [NSObjectProtocol] = []
        private var retry: Timer?
        private var waiting = false
        private var dark = false
        private var saving = false
        private var brightness = UIScreen.main.brightness

        init(url: URL, settings: Settings) {
            self.url = url; self.settings = settings
            presence = settings.camera ? Presence() : nil
            let config = WKWebViewConfiguration(), relay = Relay()
            config.websiteDataStore = .default()       // keeps the pairing cookie between launches
            config.allowsInlineMediaPlayback = true
            config.userContentController.add(relay, name: "desk")
            webView = WKWebView(frame: .zero, configuration: config)
            super.init()
            relay.target = self
            webView.isOpaque = false
            webView.backgroundColor = UIColor(red: 0.043, green: 0.055, blue: 0.067, alpha: 1)
            webView.scrollView.backgroundColor = webView.backgroundColor
            webView.scrollView.contentInsetAdjustmentBehavior = .never
            webView.scrollView.bounces = false
            webView.navigationDelegate = self
            webView.uiDelegate = self
            presence?.onChange = { [weak self] here in self?.tell("deskPresence", "\(here)") }
            presence?.onAccess = { [weak self] in self?.sendCamera() }
            presence?.start()
            load()
            // Come back alone when the network returns or the app comes to the front.
            monitor.pathUpdateHandler = { [weak self] path in if path.status == .satisfied { DispatchQueue.main.async { if self?.waiting == true { self?.load() } } } }
            monitor.start(queue: .main)
            UIDevice.current.isBatteryMonitoringEnabled = true
            for name in [UIApplication.willEnterForegroundNotification, UIDevice.batteryStateDidChangeNotification, UIDevice.batteryLevelDidChangeNotification] {
                observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in self?.checkPower(); if self?.waiting == true { self?.load() } })
            }
            checkPower()
        }
        func stop() {
            retry?.invalidate(); monitor.cancel(); presence?.stop(); observers.forEach(NotificationCenter.default.removeObserver)
            UIApplication.shared.isIdleTimerDisabled = false
            if dark { UIScreen.main.brightness = brightness }
        }

        // The screen stays on while charging. An iPad also stays on above 20% battery; an iPhone on battery sleeps as usual.
        private func checkPower() {
            let d = UIDevice.current, plugged = d.batteryState == .charging || d.batteryState == .full, pad = d.userInterfaceIdiom == .pad
            let low = !plugged && d.batteryState != .unknown && (!pad || d.batteryLevel < 0.2)
            UIApplication.shared.isIdleTimerDisabled = !low
            if low != saving { saving = low; if low { presence?.stop() } else { presence?.start() } }
            tell("deskPower", "\(low)")
        }
        private func tell(_ function: String, _ value: String) { webView.evaluateJavaScript("window.\(function) && window.\(function)(\(value))") }
        private func sendCamera() {
            guard settings.camera else { return tell("deskCamera", "'off'") }
            switch AVCaptureDevice.authorizationStatus(for: .video) { case .authorized: tell("deskCamera", "'granted'"); case .denied, .restricted: tell("deskCamera", "'denied'"); default: tell("deskCamera", "'asking'") }
        }

        private func load() { retry?.invalidate(); waiting = false; webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)) }
        private func wait() {
            waiting = true; retry?.invalidate()
            retry = Timer.scheduledTimer(withTimeInterval: 5, repeats: false) { [weak self] _ in self?.load() }
            webView.loadHTMLString("""
            <html><head><meta name="viewport" content="width=device-width"></head><body style="background:#0b0e11;color:#9ba6af;font:17px -apple-system;display:grid;place-content:center;justify-items:center;gap:18px;height:100vh;margin:0;text-align:center">
            <div>Looking for your Mac...</div><a href="desk://setup" style="color:#3cc7b3;text-decoration:none;padding:12px">Change the address</a></body></html>
            """, baseURL: nil)
        }
        func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError error: Error) { if (error as NSError).code != NSURLErrorCancelled && !waiting { wait() } }
        func webView(_ w: WKWebView, didFail n: WKNavigation!, withError error: Error) { if (error as NSError).code != NSURLErrorCancelled && !waiting { wait() } }
        func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }
        func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            if r.isForMainFrame, let http = r.response as? HTTPURLResponse, http.statusCode == 403 || http.statusCode >= 500 { decisionHandler(.cancel); wait(); return }
            decisionHandler(.allow)
        }
        // Only the Mac's own page fills the screen. Any other web page opens in a sheet on top, so Desk stays in front.
        func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let to = a.request.url else { return decisionHandler(.cancel) }
            if to.scheme == "desk" { settings.editing = true; return decisionHandler(.cancel) }
            if a.targetFrame?.isMainFrame == true, to.scheme != "about", to.host != url.host || to.port != url.port { present(to); return decisionHandler(.cancel) }
            decisionHandler(.allow)
        }
        func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let to = a.request.url { present(to) }; return nil }

        // Messages from the page. away: nobody is there, drop the backlight. open: show a web page in a sheet.
        // setup: change the Mac's address. ready: the page has loaded.
        func receive(_ message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any] else { return }
            if let away = body["away"] as? Bool, away != dark {
                if away { brightness = max(UIScreen.main.brightness, 0.2) }
                dark = away; UIScreen.main.brightness = away ? 0 : brightness
            }
            if let s = body["open"] as? String, let to = URL(string: s) { present(to) }
            if body["setup"] != nil { settings.editing = true }
            if body["ready"] != nil { sendCamera(); checkPower() }
        }
        private func present(_ to: URL) {
            guard to.scheme == "http" || to.scheme == "https", var top = webView.window?.rootViewController else { return }
            while let next = top.presentedViewController { top = next }
            let sheet = SFSafariViewController(url: to)
            sheet.preferredControlTintColor = UIColor(red: 0.235, green: 0.78, blue: 0.70, alpha: 1)
            sheet.modalPresentationStyle = .pageSheet
            top.present(sheet, animated: true)
        }
    }
}
