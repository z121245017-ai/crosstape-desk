import Foundation
import AVFoundation
import CoreGraphics
import ImageIO
import AppKit

let args = CommandLine.arguments
let framesDir = args.count > 1 ? args[1] : "docs/frames"
let outVideo = args.count > 2 ? args[2] : "docs/demo.mp4"
let outLogo = args.count > 3 ? args[3] : "docs/crosstape_logo.png"

func drawText(_ ctx: CGContext, text: String, rect: CGRect, fontSize: CGFloat, weight: NSFont.Weight, color: NSColor, align: NSTextAlignment = .center, mono: Bool = false) {
    let font: NSFont = mono ? NSFont.monospacedSystemFont(ofSize: fontSize, weight: weight) : NSFont.systemFont(ofSize: fontSize, weight: weight)
    let para = NSMutableParagraphStyle()
    para.alignment = align
    para.lineBreakMode = .byWordWrapping
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color, .paragraphStyle: para]
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: true)
    NSAttributedString(string: text, attributes: attrs).draw(in: rect)
    NSGraphicsContext.restoreGraphicsState()
}

// 1. Render 512x512 square CrossTape Desk Logo PNG
do {
    let s = 512
    guard let ctx = CGContext(data: nil, width: s, height: s, bitsPerComponent: 8, bytesPerRow: s * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { fatalError() }
    ctx.translateBy(x: 0, y: CGFloat(s)); ctx.scaleBy(x: 1, y: -1)
    ctx.setFillColor(NSColor(red: 0.027, green: 0.043, blue: 0.078, alpha: 1).cgColor)
    ctx.fill(CGRect(x: 0, y: 0, width: s, height: s))
    ctx.setStrokeColor(NSColor(red: 0.961, green: 0.620, blue: 0.043, alpha: 0.55).cgColor)
    ctx.setLineWidth(6)
    ctx.stroke(CGRect(x: 26, y: 26, width: s - 52, height: s - 52))

    // Dual-tape signal bars
    ctx.setFillColor(NSColor(red: 0.961, green: 0.620, blue: 0.043, alpha: 0.92).cgColor)
    ctx.fill(CGRect(x: 112, y: 120, width: 170, height: 34))
    ctx.setFillColor(NSColor(red: 0.133, green: 0.827, blue: 0.933, alpha: 0.92).cgColor)
    ctx.fill(CGRect(x: 230, y: 174, width: 170, height: 34))

    drawText(ctx, text: "CT", rect: CGRect(x: 112, y: 224, width: 288, height: 128), fontSize: 112, weight: .heavy, color: .white)
    drawText(ctx, text: "CROSSTAPE DESK", rect: CGRect(x: 36, y: 398, width: 440, height: 52), fontSize: 34, weight: .bold, color: NSColor(red: 0.988, green: 0.827, blue: 0.302, alpha: 1), mono: true)

    let url = URL(fileURLWithPath: outLogo)
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    guard let img = ctx.makeImage(), let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { fatalError() }
    CGImageDestinationAddImage(dest, img, nil)
    guard CGImageDestinationFinalize(dest) else { fatalError() }
    print("Rendered logo:", outLogo)
}

// 2. Render 1280x720 HD Demo Video
struct Slide { let img: String?; let badge: String; let title: String; let sub: String; let cap: String; let dur: Double }
let slides: [Slide] = [
    Slide(img: nil, badge: "SOSOVALUE BUILDATHON WAVE 3 · ONE-PERSON ON-CHAIN FINANCE BUSINESS", title: "CrossTape Desk", sub: "Live SoDEX Crypto & Tokenized-Equity Basis Radar + SoSoValue OpenAPI v1 Intelligence + L2 Risk-Gated Execution", cap: "Live Mainnet & Testnet SoDEX Orderbooks · SoSoValue ETF/SSI/News SDK · Pre-Trade Guardrails · Subscriber Brief", dur: 5.0),
    Slide(img: "\(framesDir)/01-live-radar.png", badge: "01 · LIVE SODEX MULTI-ASSET BASIS & FUNDING CARRY RADAR", title: "100+ Live Crypto & Tokenized US Equity Markets Scored in Real Time", sub: "Streams live mark/index basis, annualized funding APR, top-of-book spreads, and ValueChain L1 block height directly from SoDEX", cap: "GET mainnet-gw.sodex.dev/api/v1/{perps,spot}/markets/tickers + orderbook · 1-click Mainnet/Testnet toggle", dur: 10.0),
    Slide(img: "\(framesDir)/02-risk-guardrails.png", badge: "02 · LIVE L2 ORDERBOOK VWAP SLIPPAGE & PRE-TRADE RISK GUARDRAILS", title: "Walks Real ValueChain L2 Depth & Blocks Oversized or Illiquid Tickets", sub: "Computes exact VWAP & slippage bps; blocks $125k cap breach & stages human-confirmed EIP-712 payloads with zero auto-sign", cap: "4 hard guardrails: Max Slippage (25 bps), Spread (15 bps), Funding Crowding (65% APR), Notional Cap ($50k)", dur: 10.0),
    Slide(img: "\(framesDir)/03-sosovalue-macro.png", badge: "03 · SOSOVALUE OPENAPI V1 (ETF FLOWS · SSI INDICES · HOT NEWS)", title: "Unified Macro Intelligence Fused With Live Tokenized-Stock Orderbooks", sub: "Typed x-soso-api-key client for /etfs/summary-history, /indices, and /news/hot paired with live SoDEX tokenized-equity spot feeds", cap: "Supports instant BYOK live SoSoValue OpenAPI v1 refresh + zero-setup verified baseline for evaluators", dur: 9.5),
    Slide(img: "\(framesDir)/04-brief-publisher.png", badge: "04 · ONE-PERSON FINANCE BUSINESS — AUTOMATED SUBSCRIBER BRIEF PUBLISHER", title: "Turns Live Signals Into a Monetizable Daily Research & Execution Brief", sub: "Synthesizes Market Regime, 3D BTC ETF Flows, ValueChain block height, and Top 3 Quant Signals into copy-ready Markdown", cap: "Complete Research -> Signal -> Risk Gate -> Subscriber Distribution workflow in one open-source terminal", dur: 9.0),
    Slide(img: nil, badge: "CROSSTAPE DESK · MIT OPEN-SOURCE · SOSOVALUE + SODEX", title: "One Person. Institutional On-Chain Desk.", sub: "4/4 Vitest Quant Tests · Live SoDEX Mainnet/Testnet QA PASS · Zero-Setup Interactive Terminal", cap: "GitHub: z121245017-ai/crosstape-desk  |  Live Demo: z121245017-ai.github.io/crosstape-desk", dur: 5.0)
]

let w = 1280, h = 720, fps: Int32 = 30
func loadImg(_ p: String) -> CGImage? {
    guard let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(s, 0, nil)
}

let outURL = URL(fileURLWithPath: outVideo)
try? FileManager.default.removeItem(at: outURL)
let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 2_600_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoMaxKeyFrameIntervalKey: 60]
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA), kCVPixelBufferWidthKey as String: w, kCVPixelBufferHeightKey as String: h
])
writer.add(input); writer.startWriting(); writer.startSession(atSourceTime: .zero)
guard let pool = adaptor.pixelBufferPool else { fatalError() }

func makePB(_ sl: Slide) -> CVPixelBuffer {
    var pbOut: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pbOut)
    let pb = pbOut!
    CVPixelBufferLockBaseAddress(pb, []); defer { CVPixelBufferUnlockBaseAddress(pb, []) }
    let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb), width: w, height: h, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
    ctx.translateBy(x: 0, y: CGFloat(h)); ctx.scaleBy(x: 1, y: -1)
    ctx.setFillColor(NSColor(red: 0.027, green: 0.043, blue: 0.078, alpha: 1).cgColor)
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    ctx.setFillColor(NSColor(red: 0.961, green: 0.620, blue: 0.043, alpha: 0.95).cgColor)
    ctx.fill(CGRect(x: 0, y: 0, width: w / 2, height: 4))
    ctx.setFillColor(NSColor(red: 0.133, green: 0.827, blue: 0.933, alpha: 0.95).cgColor)
    ctx.fill(CGRect(x: w / 2, y: 0, width: w / 2, height: 4))

    let amber = NSColor(red: 0.988, green: 0.827, blue: 0.302, alpha: 1)
    let cyan = NSColor(red: 0.404, green: 0.910, blue: 0.976, alpha: 1)
    let whiteSoft = NSColor(red: 0.93, green: 0.95, blue: 0.98, alpha: 1)
    let muted = NSColor(red: 0.58, green: 0.65, blue: 0.76, alpha: 1)

    if let p = sl.img, let cg = loadImg(p) {
        drawText(ctx, text: sl.badge, rect: CGRect(x: 40, y: 18, width: 1200, height: 22), fontSize: 13, weight: .bold, color: amber, mono: true)
        drawText(ctx, text: sl.title, rect: CGRect(x: 40, y: 42, width: 1200, height: 34), fontSize: 23, weight: .bold, color: whiteSoft)
        drawText(ctx, text: sl.sub, rect: CGRect(x: 50, y: 78, width: 1180, height: 26), fontSize: 14.2, weight: .regular, color: muted)

        let aspect = CGFloat(cg.width) / CGFloat(max(1, cg.height))
        let maxH: CGFloat = 516, maxW: CGFloat = 1140
        var dw = maxH * aspect, dh = maxH
        if dw > maxW { dw = maxW; dh = maxW / aspect }
        let fr = CGRect(x: (CGFloat(w) - dw) / 2, y: 114 + (maxH - dh) / 2, width: dw, height: dh)
        ctx.setStrokeColor(NSColor(red: 0.961, green: 0.620, blue: 0.043, alpha: 0.5).cgColor)
        ctx.setLineWidth(1.5); ctx.stroke(fr.insetBy(dx: -6, dy: -6))
        ctx.saveGState(); ctx.translateBy(x: fr.origin.x, y: fr.origin.y + fr.size.height); ctx.scaleBy(x: 1, y: -1)
        ctx.interpolationQuality = .high; ctx.draw(cg, in: CGRect(origin: .zero, size: fr.size)); ctx.restoreGState()

        ctx.setFillColor(NSColor(red: 0.055, green: 0.082, blue: 0.145, alpha: 1).cgColor)
        ctx.fill(CGRect(x: 40, y: 650, width: 1200, height: 48))
        ctx.setStrokeColor(NSColor(red: 0.133, green: 0.827, blue: 0.933, alpha: 0.55).cgColor)
        ctx.setLineWidth(1); ctx.stroke(CGRect(x: 40, y: 650, width: 1200, height: 48))
        drawText(ctx, text: sl.cap, rect: CGRect(x: 56, y: 663, width: 1168, height: 26), fontSize: 14.2, weight: .semibold, color: cyan, mono: true)
    } else {
        let box = CGRect(x: 90, y: 140, width: 1100, height: 440)
        ctx.setFillColor(NSColor(red: 0.051, green: 0.078, blue: 0.130, alpha: 1).cgColor); ctx.fill(box)
        ctx.setStrokeColor(NSColor(red: 0.961, green: 0.620, blue: 0.043, alpha: 0.65).cgColor); ctx.setLineWidth(2); ctx.stroke(box)
        drawText(ctx, text: sl.badge, rect: CGRect(x: 120, y: 196, width: 1040, height: 28), fontSize: 14.5, weight: .bold, color: amber, mono: true)
        drawText(ctx, text: sl.title, rect: CGRect(x: 120, y: 252, width: 1040, height: 76), fontSize: 56, weight: .bold, color: whiteSoft)
        drawText(ctx, text: sl.sub, rect: CGRect(x: 130, y: 348, width: 1020, height: 72), fontSize: 20.5, weight: .medium, color: muted)
        drawText(ctx, text: sl.cap, rect: CGRect(x: 120, y: 468, width: 1040, height: 44), fontSize: 15, weight: .semibold, color: cyan, mono: true)
    }
    return pb
}

var cur: Int64 = 0
for sl in slides {
    let pb = makePB(sl)
    let cnt = Int64(sl.dur * Double(fps))
    var off: Int64 = 0
    while off < cnt {
        while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
        adaptor.append(pb, withPresentationTime: CMTime(value: cur + off, timescale: fps))
        off += 15
    }
    cur += cnt
}
while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
adaptor.append(makePB(slides.last!), withPresentationTime: CMTime(value: cur, timescale: fps))
input.markAsFinished()
let sem = DispatchSemaphore(value: 0); writer.finishWriting { sem.signal() }; sem.wait()
let bytes = (try FileManager.default.attributesOfItem(atPath: outVideo)[.size] as? Int64) ?? 0
print(String(format: "Rendered video: %@ (%.1fs, %lld bytes)", outVideo, Double(cur)/Double(fps), bytes))
