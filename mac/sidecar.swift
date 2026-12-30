// sidecar: list, connect or disconnect Sidecar displays, for the Desk helper.
// Uses macOS's own SidecarCore framework (private, so a macOS update can break it).
import Foundation

guard let bundle = Bundle(path: "/System/Library/PrivateFrameworks/SidecarCore.framework"), bundle.load(),
      let cls = NSClassFromString("SidecarDisplayManager") as? NSObject.Type,
      let mgr = cls.perform(NSSelectorFromString("sharedManager"))?.takeUnretainedValue() as? NSObject
else { FileHandle.standardError.write("Sidecar is not available on this Mac\n".data(using: .utf8)!); exit(2) }

func devices() -> [NSObject] {
    // discovery runs in the background; give it a few seconds
    for _ in 0..<12 { let d = (mgr.perform(NSSelectorFromString("devices"))?.takeUnretainedValue() as? [NSObject]) ?? []; if !d.isEmpty { return d }; RunLoop.current.run(until: Date().addingTimeInterval(0.5)) }
    return (mgr.perform(NSSelectorFromString("devices"))?.takeUnretainedValue() as? [NSObject]) ?? []
}
func name(_ d: NSObject) -> String { (d.value(forKey: "name") as? String) ?? "?" }

let args = CommandLine.arguments.dropFirst()
let cmd = args.first ?? "list"
switch cmd {
case "connected":
    // devices that are a Sidecar display right now
    var names: [String] = []
    for sel in ["connectedDevices", "connectedDevicesIncludingHidden"] where mgr.responds(to: NSSelectorFromString(sel)) {
        if let d = mgr.perform(NSSelectorFromString(sel))?.takeUnretainedValue() as? [NSObject] { names = d.map { name($0) }; break }
    }
    print(String(data: try! JSONSerialization.data(withJSONObject: names), encoding: .utf8)!)
case "list":
    let list = devices().map { name($0) }
    print(String(data: try! JSONSerialization.data(withJSONObject: list), encoding: .utf8)!)
case "connect", "disconnect":
    let want = args.dropFirst().joined(separator: " ")
    guard let dev = devices().first(where: { want.isEmpty || name($0) == want }) else { FileHandle.standardError.write("No matching Sidecar device\n".data(using: .utf8)!); exit(3) }
    let done = DispatchSemaphore(value: 0)
    var failure: String? = nil
    let block: @convention(block) (NSError?) -> Void = { err in failure = err?.localizedDescription; done.signal() }
    let sel = NSSelectorFromString(cmd == "connect" ? "connectToDevice:completion:" : "disconnectFromDevice:completion:")
    guard mgr.responds(to: sel) else { FileHandle.standardError.write("This macOS has no \(cmd) call\n".data(using: .utf8)!); exit(4) }
    _ = mgr.perform(sel, with: dev, with: unsafeBitCast(block, to: AnyObject.self))
    if done.wait(timeout: .now() + 30) == .timedOut { FileHandle.standardError.write("Timed out\n".data(using: .utf8)!); exit(5) }
    if let f = failure { FileHandle.standardError.write("\(f)\n".data(using: .utf8)!); exit(6) }
    print("\(cmd)ed \(name(dev))")
default:
    print("usage: sidecar list | connect [name] | disconnect [name]"); exit(1)
}
