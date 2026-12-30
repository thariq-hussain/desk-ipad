// deskkeys: the Mac side of Desk's touch bar.
//   deskkeys watch                              prints {"name","bundle"} each time the front app changes (no permission needed)
//   deskkeys serve <fifo> <bar.json> <status>   presses keys for ids read from <fifo>, only ids listed in bar.json
//   deskkeys ask                                asks macOS to list deskkeys under Accessibility (you switch it on yourself)
// serve runs as its own LaunchAgent, so the Accessibility permission belongs to deskkeys alone.
// It never reads window titles or what is on screen, and logs nothing about what it pressed.
import AppKit
import Foundation

let args = CommandLine.arguments
func out(_ o: Any) { if let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) { print(s); fflush(stdout) } }

switch args.count > 1 ? args[1] : "" {
case "watch":
    func tell(_ a: NSRunningApplication?) { out(["name": a?.localizedName ?? "", "bundle": a?.bundleIdentifier ?? ""]) }
    tell(NSWorkspace.shared.frontmostApplication)
    NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { n in
        tell(n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)
    }
    RunLoop.main.run()

case "ask":
    _ = CGRequestPostEventAccess()
    out(["trusted": CGPreflightPostEventAccess()])

case "serve":
    guard args.count >= 5 else { exit(2) }
    let fifo = args[2], conf = args[3], status = args[4]
    // US keyboard virtual key codes for the keys bar.json may use
    let codes: [String: CGKeyCode] = ["a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34, "p": 35, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46, ".": 47, "`": 50, "space": 49, "escape": 53, "tab": 48, "left": 123, "right": 124, "down": 125, "up": 126]
    let media: [String: Int32] = ["media.playpause": 16, "media.next": 17, "media.prev": 18, "sound.up": 0, "sound.down": 1, "sound.mute": 7] // NX_KEYTYPE_PLAY, NEXT, PREVIOUS, SOUND_UP, SOUND_DOWN, MUTE (the Mac shows its volume overlay)
    func load() -> [String: [String: Any]] {
        guard let d = FileManager.default.contents(atPath: conf), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return [:] }
        return j["keys"] as? [String: [String: Any]] ?? [:]
    }
    func writeStatus() {
        let s: [String: Any] = ["trusted": CGPreflightPostEventAccess(), "at": Int(Date().timeIntervalSince1970 * 1000)]
        if let d = try? JSONSerialization.data(withJSONObject: s) { try? d.write(to: URL(fileURLWithPath: status)) }
    }
    func press(_ code: CGKeyCode, _ mods: [String]) {
        var flags: CGEventFlags = []
        for m in mods { switch m { case "cmd": flags.insert(.maskCommand); case "shift": flags.insert(.maskShift); case "opt": flags.insert(.maskAlternate); case "ctrl": flags.insert(.maskControl); default: break } }
        let src = CGEventSource(stateID: .hidSystemState)
        let pid = NSWorkspace.shared.frontmostApplication?.processIdentifier
        for down in [true, false] { let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down); e?.flags = flags; if let pid { e?.postToPid(pid) } else { e?.post(tap: .cghidEventTap) } }
    }
    func mediaKey(_ k: Int32) {
        for down in [true, false] {
            let flags = NSEvent.ModifierFlags(rawValue: down ? 0xa00 : 0xb00)
            let data1 = Int((k << 16) | ((down ? 0xa : 0xb) << 8))
            let e = NSEvent.otherEvent(with: .systemDefined, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: 0, context: nil, subtype: 8, data1: data1, data2: -1)
            e?.cgEvent?.post(tap: .cghidEventTap)
        }
    }
    let app = NSApplication.shared; app.setActivationPolicy(.accessory)
    var hudWin: NSPanel? = nil, hudHide: DispatchWorkItem? = nil
    func showHud(_ vol: Int, _ muted: Bool, _ device: String) {
        let w: CGFloat = 260, h: CGFloat = 56
        guard let scr = NSScreen.main else { return }
        let f = scr.visibleFrame, frame = NSRect(x: f.maxX - w - 16, y: f.maxY - h - 12, width: w, height: h)
        let p = hudWin ?? {
            let p = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            p.level = .statusBar; p.isOpaque = false; p.backgroundColor = .clear; p.hasShadow = true; p.ignoresMouseEvents = true
            p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
            let fx = NSVisualEffectView(frame: NSRect(origin: .zero, size: frame.size)); fx.material = .hudWindow; fx.state = .active; fx.wantsLayer = true; fx.layer?.cornerRadius = h / 2; fx.layer?.masksToBounds = true
            p.contentView = fx; hudWin = p; return p }()
        p.setFrame(frame, display: false)
        let fx = p.contentView!; fx.subviews.forEach { $0.removeFromSuperview() }
        let name = muted ? "speaker.slash.fill" : device.lowercased().contains("headphone") ? "headphones" : vol < 34 ? "speaker.wave.1.fill" : vol < 67 ? "speaker.wave.2.fill" : "speaker.wave.3.fill"
        let icon = NSImageView(frame: NSRect(x: 18, y: 16, width: 24, height: 24)); icon.image = NSImage(systemSymbolName: name, accessibilityDescription: nil); icon.contentTintColor = .labelColor; fx.addSubview(icon)
        let track = NSView(frame: NSRect(x: 54, y: 25, width: w - 54 - 22, height: 6)); track.wantsLayer = true; track.layer?.cornerRadius = 3; track.layer?.backgroundColor = NSColor.labelColor.withAlphaComponent(0.18).cgColor; fx.addSubview(track)
        let fill = NSView(frame: NSRect(x: 0, y: 0, width: track.frame.width * CGFloat(muted ? 0 : max(0, min(100, vol))) / 100, height: 6)); fill.wantsLayer = true; fill.layer?.cornerRadius = 3; fill.layer?.backgroundColor = NSColor.labelColor.cgColor; track.addSubview(fill)
        let lab = NSTextField(labelWithString: device.isEmpty ? "Volume" : device); lab.font = .systemFont(ofSize: 10.5, weight: .medium); lab.textColor = .secondaryLabelColor; lab.frame = NSRect(x: 54, y: 34, width: w - 76, height: 14); fx.addSubview(lab)
        p.alphaValue = 1; p.orderFrontRegardless()
        hudHide?.cancel(); let job = DispatchWorkItem { NSAnimationContext.runAnimationGroup({ $0.duration = 0.35; p.animator().alphaValue = 0 }, completionHandler: { p.orderOut(nil) }) }
        hudHide = job; DispatchQueue.main.asyncAfter(deadline: .now() + 1.4, execute: job)
    }
    // ---- remote trackpad and keyboard (the iPad's panel) ----
    var held: Set<String> = [] // mouse buttons and modifiers currently down, so they can always be released
    let special: [String: CGKeyCode] = ["return": 36, "delete": 51, "fwddelete": 117, "escape": 53, "tab": 48, "space": 49, "left": 123, "right": 124, "down": 125, "up": 126, "home": 115, "end": 119, "pageup": 116, "pagedown": 121]
    func flagsOf(_ mods: [String]) -> CGEventFlags { var f: CGEventFlags = []; for m in mods { switch m { case "cmd": f.insert(.maskCommand); case "shift": f.insert(.maskShift); case "opt": f.insert(.maskAlternate); case "ctrl": f.insert(.maskControl); default: break } }; return f }
    func cursor() -> CGPoint { CGEvent(source: nil)?.location ?? .zero }
    func clampToScreens(_ p: CGPoint) -> CGPoint {
        var u = CGRect.null; var n: UInt32 = 0; CGGetActiveDisplayList(0, nil, &n); var ids = [CGDirectDisplayID](repeating: 0, count: Int(n)); CGGetActiveDisplayList(n, &ids, &n)
        for d in ids { u = u.union(CGDisplayBounds(d)) }
        if u.isNull { return p }
        if ids.contains(where: { CGDisplayBounds($0).contains(p) }) { return p }
        return CGPoint(x: min(max(p.x, u.minX), u.maxX - 1), y: min(max(p.y, u.minY), u.maxY - 1))
    }
    func mouse(_ type: CGEventType, _ at: CGPoint, _ button: CGMouseButton = .left, clicks: Int64 = 1) {
        let e = CGEvent(mouseEventSource: CGEventSource(stateID: .hidSystemState), mouseType: type, mouseCursorPosition: at, mouseButton: button)
        e?.setIntegerValueField(.mouseEventClickState, value: clicks); e?.post(tap: .cghidEventTap)
    }
    func releaseAll() {
        let at = cursor()
        if held.contains("left") { mouse(.leftMouseUp, at) }
        if held.contains("right") { mouse(.rightMouseUp, at, .right) }
        held.removeAll()
        let e = CGEvent(keyboardEventSource: nil, virtualKey: 56, keyDown: false); e?.flags = []; e?.post(tap: .cghidEventTap) // clear any modifier state
    }
    func remote(_ f: [String]) {
        guard let op = f.first else { return }
        switch op {
        case "m": // move by dx dy (already accelerated on the iPad)
            guard f.count >= 3, let dx = Double(f[1]), let dy = Double(f[2]) else { return }
            let c = cursor(), p = clampToScreens(CGPoint(x: c.x + dx, y: c.y + dy))
            mouse(held.contains("left") ? .leftMouseDragged : .mouseMoved, p)
        case "c": // click: left, right, double
            let at = cursor(), kind = f.count > 1 ? f[1] : "left"
            if kind == "right" { mouse(.rightMouseDown, at, .right); mouse(.rightMouseUp, at, .right) }
            else if kind == "double" { mouse(.leftMouseDown, at, clicks: 2); mouse(.leftMouseUp, at, clicks: 2) } // the second click of a double-click (the iPad sends the first as a plain click)
            else { mouse(.leftMouseDown, at); mouse(.leftMouseUp, at) }
        case "d": // drag: down or up
            let at = cursor()
            if f.count > 1 && f[1] == "down" { mouse(.leftMouseDown, at); held.insert("left") } else { mouse(.leftMouseUp, at); held.remove("left") }
        case "s": // scroll by dx dy pixels
            guard f.count >= 3, let dx = Int32(f[1]), let dy = Int32(f[2]) else { return }
            CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0)?.post(tap: .cghidEventTap)
        case "k": // a key with modifiers: "k <name|char> [cmd,shift,...]"
            guard f.count >= 2 else { return }
            let mods = f.count > 2 ? f[2].split(separator: ",").map(String.init) : []
            let code = special[f[1]] ?? (f[1].count == 1 ? codes[f[1].lowercased()] : nil)
            guard let code else { return }
            let src = CGEventSource(stateID: .hidSystemState)
            for down in [true, false] { let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down); e?.flags = flagsOf(mods); e?.post(tap: .cghidEventTap) }
        case "t": // type text as it is (any language), in small pieces
            let text = f.dropFirst().joined(separator: " ")
            var chunk: [UniChar] = []
            func flush() { guard !chunk.isEmpty else { return }; for down in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down); e?.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk); e?.post(tap: .cghidEventTap) }; chunk = [] }
            for u in text.utf16 { chunk.append(u); if chunk.count >= 16 { flush() } }
            flush()
        case "r": releaseAll()
        default: break
        }
    }
    if access(fifo, F_OK) != 0 { mkfifo(fifo, 0o600) }
    writeStatus()
    let started = Date()
    Timer.scheduledTimer(withTimeInterval: 10, repeats: true) { _ in
        writeStatus()
        // macOS applies a new permission only to a fresh process: while not allowed, start over each minute (launchd restarts it)
        if !CGPreflightPostEventAccess() && Date().timeIntervalSince(started) > 60 { exit(0) }
    }
    Thread {
        while true {
            guard let h = FileHandle(forReadingAtPath: fifo) else { sleep(1); continue }
            let text = String(data: h.readDataToEndOfFile(), encoding: .utf8) ?? ""
            h.closeFile()
            let keys = load()
            for id in text.split(separator: "\n").map(String.init) where !id.isEmpty {
                if id.hasPrefix("in ") { // the remote trackpad and keyboard; never logged
                    let f = id.dropFirst(3).split(separator: " ", omittingEmptySubsequences: false).map(String.init)
                    DispatchQueue.main.async { remote(f) }
                    continue
                }
                if id.hasPrefix("hud ") { // "hud <0-100> <0|1> <output name>" from the helper
                    let f = id.split(separator: " ", maxSplits: 3).map(String.init)
                    if f.count >= 3, let v = Int(f[1]) { let dev = f.count > 3 ? String(f[3].prefix(40)) : ""; DispatchQueue.main.async { showHud(v, f[2] == "1", dev) } }
                    continue
                }
                if id == "ask" { DispatchQueue.main.async { _ = CGRequestPostEventAccess(); writeStatus() }; continue } // you tapped Set up: macOS lists deskkeys, you switch it on
                if let k = media[id] { DispatchQueue.main.async { mediaKey(k) }; continue }
                guard let spec = keys[id], let key = spec["key"] as? String, let code = codes[key] else { continue } // only ids in bar.json
                let mods = spec["mods"] as? [String] ?? []
                DispatchQueue.main.async { press(code, mods) }
            }
        }
    }.start()
    app.run()

default:
    FileHandle.standardError.write("usage: deskkeys watch | serve <fifo> <bar.json> <status> | ask\n".data(using: .utf8)!)
    exit(2)
}
