// appicon <app path> <out.png> [size]: draws an app's icon the way Finder shows it, as a PNG. Used by Desk's helper.
import AppKit
let a = CommandLine.arguments
guard a.count >= 3 else { FileHandle.standardError.write("usage: appicon <app> <out.png> [size]\n".data(using: .utf8)!); exit(2) }
let size = a.count > 3 ? CGFloat(Double(a[3]) ?? 128) : 128
let icon = NSWorkspace.shared.icon(forFile: a[1])
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
icon.draw(in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy, fraction: 1)
NSGraphicsContext.restoreGraphicsState()
guard let png = rep.representation(using: .png, properties: [:]) else { exit(1) }
do { try png.write(to: URL(fileURLWithPath: a[2])) } catch { exit(1) }
