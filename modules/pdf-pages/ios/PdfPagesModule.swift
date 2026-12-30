import ExpoModulesCore
import PDFKit
import UIKit

// Páginas de PDF em JPEG com o PDFKit. Nenhum log e nenhuma mensagem de erro leva
// caminho ou conteúdo do arquivo (CA-26).

/// Teto de pixels por página: segura a memória em PDF com página desproporcional.
private let maxPixelsPerPage: CGFloat = 16_000_000
private let maxOutputWidth = 4096.0

internal struct RenderOptions: Record {
  @Field var maxWidth: Double = 1280
  @Field var format: String = "jpeg"
  @Field var quality: Double = 0.8
  @Field var pages: [Int]?
}

internal final class PdfPasswordException: Exception {
  override var code: String { "ERR_PDF_PASSWORD" }
  override var reason: String { "O PDF exige senha para abrir" }
}

internal final class PdfCorruptException: Exception {
  override var code: String { "ERR_PDF_CORRUPT" }
  override var reason: String { "Não foi possível abrir o PDF" }
}

internal final class PdfPageException: Exception {
  override var code: String { "ERR_PDF_PAGE" }
  override var reason: String { "Página fora do intervalo do PDF" }
}

internal final class PdfRenderException: Exception {
  override var code: String { "ERR_PDF_RENDER" }
  override var reason: String { "Falha ao desenhar ou gravar a página" }
}

public class PdfPagesModule: Module {
  private let queue = DispatchQueue(label: "expo.modules.pdfpages", qos: .userInitiated)

  public func definition() -> ModuleDefinition {
    Name("PdfPages")

    AsyncFunction("getPageCount") { (url: URL) -> Int in
      return try openDocument(url).pageCount
    }.runOnQueue(queue)

    AsyncFunction("renderPages") { (url: URL, options: RenderOptions) -> [[String: Any]] in
      return try renderPages(url, options)
    }.runOnQueue(queue)
  }
}

private func openDocument(_ url: URL) throws -> PDFDocument {
  guard url.isFileURL, let document = PDFDocument(url: url) else {
    throw PdfCorruptException()
  }
  // PDF só com senha de dono já chega destravado; `isLocked` é a senha de abertura.
  if document.isLocked {
    throw PdfPasswordException()
  }
  if document.pageCount < 1 {
    throw PdfCorruptException()
  }
  return document
}

private func renderPages(_ url: URL, _ options: RenderOptions) throws -> [[String: Any]] {
  guard options.format == "jpeg", options.maxWidth >= 1, options.maxWidth <= maxOutputWidth else {
    throw PdfRenderException()
  }
  let document = try openDocument(url)
  let numbers = options.pages ?? Array(1...document.pageCount)
  // Confere tudo antes de desenhar: pedido inválido não grava nada.
  guard numbers.allSatisfy({ $0 >= 1 && $0 <= document.pageCount }) else {
    throw PdfPageException()
  }

  guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
    throw PdfRenderException()
  }
  let directory = caches.appendingPathComponent("PdfPages", isDirectory: true)
  let prefix = UUID().uuidString.lowercased()
  let quality = CGFloat(min(max(options.quality, 0), 1))
  var written: [URL] = []

  do {
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return try numbers.map { number in
      try autoreleasepool {
        guard let page = document.page(at: number - 1) else {
          throw PdfRenderException()
        }
        let file = directory.appendingPathComponent("\(prefix)-p\(number).jpg")
        let image = try draw(page, width: CGFloat(options.maxWidth.rounded()))
        guard let data = image.jpegData(compressionQuality: quality) else {
          throw PdfRenderException()
        }
        written.append(file)
        try data.write(to: file, options: .atomic)
        return [
          "uri": file.absoluteString,
          "width": Int(image.size.width),
          "height": Int(image.size.height),
          "page": number,
        ]
      }
    }
  } catch {
    written.forEach { try? FileManager.default.removeItem(at: $0) }
    throw PdfRenderException()
  }
}

private func draw(_ page: PDFPage, width: CGFloat) throws -> UIImage {
  let box = page.bounds(for: .cropBox)
  let turned = abs(page.rotation) % 180 == 90
  let pageWidth = turned ? box.height : box.width
  let pageHeight = turned ? box.width : box.height
  guard pageWidth > 0, pageHeight > 0 else {
    throw PdfRenderException()
  }

  var scale = width / pageWidth
  let pixels = width * pageHeight * scale
  if pixels > maxPixelsPerPage {
    scale *= (maxPixelsPerPage / pixels).squareRoot()
  }
  let size = CGSize(
    width: max(1, (pageWidth * scale).rounded()),
    height: max(1, (pageHeight * scale).rounded())
  )

  let format = UIGraphicsImageRendererFormat()
  format.scale = 1 // 1 ponto = 1 pixel, sem a escala da tela
  format.opaque = true
  format.preferredRange = .standard

  return UIGraphicsImageRenderer(size: size, format: format).image { renderer in
    UIColor.white.setFill()
    renderer.fill(CGRect(origin: .zero, size: size))
    let context = renderer.cgContext
    // O PDF tem origem embaixo; o UIKit, em cima.
    context.translateBy(x: 0, y: size.height)
    context.scaleBy(x: size.width / pageWidth, y: -size.height / pageHeight)
    // `draw` já aplica o /Rotate e a origem da caixa: não girar de novo.
    page.draw(with: .cropBox, to: context)
  }
}
