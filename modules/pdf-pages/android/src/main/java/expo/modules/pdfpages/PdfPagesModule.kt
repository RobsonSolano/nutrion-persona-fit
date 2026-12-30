package expo.modules.pdfpages

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.io.IOException
import java.util.UUID
import kotlin.math.roundToInt
import kotlin.math.sqrt

// Páginas de PDF em JPEG com o PdfRenderer do sistema. Nenhum log e nenhuma mensagem
// de erro leva caminho ou conteúdo do arquivo (CA-26): por isso os erros saem sem `cause`.

/** Teto de pixels por página: segura a memória em PDF com página desproporcional. */
private const val MAX_PIXELS_PER_PAGE = 16_000_000.0
private const val MAX_OUTPUT_WIDTH = 4096.0

class RenderOptions : Record {
  @Field val maxWidth: Double = 1280.0
  @Field val format: String = "jpeg"
  @Field val quality: Double = 0.8
  @Field val pages: List<Int>? = null
}

private class PdfPasswordException :
  CodedException("ERR_PDF_PASSWORD", "O PDF exige senha para abrir", null)

private class PdfCorruptException :
  CodedException("ERR_PDF_CORRUPT", "Não foi possível abrir o PDF", null)

private class PdfPageException :
  CodedException("ERR_PDF_PAGE", "Página fora do intervalo do PDF", null)

private class PdfRenderException :
  CodedException("ERR_PDF_RENDER", "Falha ao desenhar ou gravar a página", null)

class PdfPagesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PdfPages")

    // AsyncFunction roda na fila dos módulos, fora da thread principal, uma por vez
    // (o PdfRenderer não é thread-safe).
    AsyncFunction("getPageCount") { uri: String ->
      openPdf(uri).use { it.pageCount }
    }

    AsyncFunction("renderPages") { uri: String, options: RenderOptions ->
      renderPages(uri, options)
    }
  }

  private fun openPdf(uri: String): PdfRenderer {
    val parsed = Uri.parse(uri)
    val path = parsed.path
    if (parsed.scheme != "file" || path == null) throw PdfCorruptException()

    val descriptor = try {
      ParcelFileDescriptor.open(File(path), ParcelFileDescriptor.MODE_READ_ONLY)
    } catch (e: Exception) {
      throw PdfCorruptException()
    }
    // Se abrir, o descritor passa a ser do renderer, que o fecha.
    val renderer = try {
      PdfRenderer(descriptor)
    } catch (e: SecurityException) {
      descriptor.close()
      throw PdfPasswordException()
    } catch (e: Exception) {
      descriptor.close()
      throw PdfCorruptException()
    }
    if (renderer.pageCount < 1) {
      renderer.close()
      throw PdfCorruptException()
    }
    return renderer
  }

  private fun renderPages(uri: String, options: RenderOptions): List<Map<String, Any>> {
    if (options.format != "jpeg" || options.maxWidth < 1 || options.maxWidth > MAX_OUTPUT_WIDTH) {
      throw PdfRenderException()
    }
    return openPdf(uri).use { renderer ->
      val numbers = options.pages ?: (1..renderer.pageCount).toList()
      // Confere tudo antes de desenhar: pedido inválido não grava nada.
      if (numbers.any { it < 1 || it > renderer.pageCount }) throw PdfPageException()

      val cache = appContext.reactContext?.cacheDir ?: throw PdfRenderException()
      val directory = File(cache, "PdfPages")
      val prefix = UUID.randomUUID().toString()
      val quality = (options.quality.coerceIn(0.0, 1.0) * 100).roundToInt()
      val written = mutableListOf<File>()

      try {
        if (!directory.isDirectory && !directory.mkdirs()) throw IOException()
        numbers.map { number ->
          val file = File(directory, "$prefix-p$number.jpg")
          written.add(file)
          val (width, height) = renderPage(renderer, number, options.maxWidth.roundToInt(), quality, file)
          mapOf(
            "uri" to Uri.fromFile(file).toString(),
            "width" to width,
            "height" to height,
            "page" to number,
          )
        }
      } catch (e: Throwable) {
        // Inclui OutOfMemoryError: nada do que foi gravado nesta chamada fica para trás.
        written.forEach { it.delete() }
        throw PdfRenderException()
      }
    }
  }

  private fun renderPage(
    renderer: PdfRenderer,
    number: Int,
    targetWidth: Int,
    quality: Int,
    file: File,
  ): Pair<Int, Int> =
    renderer.openPage(number - 1).use { page ->
      // `page.width` e `page.height` já vêm com o /Rotate aplicado: não girar de novo.
      var scale = targetWidth.toDouble() / page.width
      val pixels = targetWidth * page.height * scale
      if (pixels > MAX_PIXELS_PER_PAGE) scale *= sqrt(MAX_PIXELS_PER_PAGE / pixels)
      val width = (page.width * scale).roundToInt().coerceAtLeast(1)
      val height = (page.height * scale).roundToInt().coerceAtLeast(1)

      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      try {
        // Sem o branco, o fundo transparente vira preto no JPEG.
        bitmap.eraseColor(Color.WHITE)
        page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        file.outputStream().use { out ->
          if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)) throw IOException()
        }
      } finally {
        bitmap.recycle()
      }
      width to height
    }
}
