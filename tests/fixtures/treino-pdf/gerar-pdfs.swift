// Gerador das fichas de treino em PDF usadas nos testes da importação (CA-40).
//
// Como rodar, da raiz do projeto (só ferramentas do macOS, sem dependência):
//   swift tests/fixtures/treino-pdf/gerar-pdfs.swift
//   node tests/fixtures/treino-pdf/extrair-itens.mjs   # regrava os itens.json
//
// O que cada ficha cobre (todos os dados de aluno são fictícios):
//   01-planilha            tabela A/B/C em colunas reais (Exercício | Séries | Reps | Descanso | Obs.)
//   02-texto-corrido       parágrafos estilo Word, com observações
//   03-dias-semana         o ficha.txt existente (bi-set, tri-set, drop set, rest-pause, cadência, isometria)
//   04-app-personal        3 páginas, um treino por página, cabeçalho com dados do aluno e rodapé repetido
//   05-duas-colunas        Treino A à esquerda e Treino B à direita, com linhas na mesma altura
//   06-abreviacoes         o ficha.txt existente (abreviações e nomes populares)
//   07-aquecimento-cardio  aquecimento, cárdio, observações gerais e um trecho ilegível
//   08-escaneado           2 páginas só imagem (tortas, com ruído, JPEG embutido) + pagina-1.jpg (1280 px)
//   09-sem-treino          cardápio de uma página (a importação deve voltar vazia)
//   10-senha               a ficha 01 com senha de abertura 1234
//   11-doze-paginas        12 páginas (fichas 01 e 02 alternadas), para o limite de páginas e a CPU
//
// Determinismo: o ruído usa semente fixa; o texto dos PDFs não muda entre execuções
// (o arquivo em si muda só nos metadados de data e identificador).
//
// Conferência manual (depois de mudar o gerador): abrir 2 ou 3 PDFs no Preview, ex.:
//   open tests/fixtures/treino-pdf/{01-planilha,05-duas-colunas,08-escaneado}/ficha.pdf

import AppKit
import CoreText
import PDFKit

let base = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let pageSize = CGSize(width: 595, height: 842) // A4 em pontos

func falhar(_ mensagem: String) -> Never {
    FileHandle.standardError.write(Data((mensagem + "\n").utf8))
    exit(1)
}

func destino(_ pasta: String, _ arquivo: String = "ficha.pdf") -> URL {
    let dir = base.appendingPathComponent(pasta)
    try! FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir.appendingPathComponent(arquivo)
}

// MARK: - Desenho

/// Escreve uma linha; `y` é a linha de base contada a partir do TOPO da página.
func texto(_ ctx: CGContext, _ s: String, _ x: CGFloat, _ y: CGFloat, tamanho: CGFloat = 11, negrito: Bool = false) {
    let fonte = NSFont(name: negrito ? "Helvetica-Bold" : "Helvetica", size: tamanho)!
    // Sem ligaduras: o PDF.js precisa devolver "fi" como duas letras.
    let linha = CTLineCreateWithAttributedString(
        NSAttributedString(string: s, attributes: [.font: fonte, .ligature: 0]))
    ctx.textPosition = CGPoint(x: x, y: pageSize.height - y)
    CTLineDraw(linha, ctx)
}

func linhaDeGrade(_ ctx: CGContext, _ y: CGFloat) {
    ctx.setStrokeColor(gray: 0.7, alpha: 1)
    ctx.setLineWidth(0.5)
    ctx.move(to: CGPoint(x: 36, y: pageSize.height - y))
    ctx.addLine(to: CGPoint(x: pageSize.width - 36, y: pageSize.height - y))
    ctx.strokePath()
}

func gerar(_ url: URL, _ paginas: [(CGContext) -> Void]) {
    var caixa = CGRect(origin: .zero, size: pageSize)
    guard let ctx = CGContext(url as CFURL, mediaBox: &caixa, nil) else { falhar("não abriu \(url.path)") }
    for desenhar in paginas {
        ctx.beginPDFPage(nil)
        desenhar(ctx)
        ctx.endPDFPage()
    }
    ctx.closePDF()
}

/// Linhas em sequência; linha vazia vira espaço e linha começada por "# " sai em negrito.
func bloco(_ ctx: CGContext, _ linhas: [String], x: CGFloat = 40, y: CGFloat = 60, passo: CGFloat = 18) {
    for (i, l) in linhas.enumerated() where !l.isEmpty {
        let titulo = l.hasPrefix("# ")
        texto(ctx, titulo ? String(l.dropFirst(2)) : l, x, y + CGFloat(i) * passo,
              tamanho: titulo ? 13 : 11, negrito: titulo)
    }
}

// MARK: - 01 planilha

let colunas: [CGFloat] = [40, 250, 305, 375, 450]

typealias Tabela = (titulo: String, linhas: [[String]])

let planilha: [Tabela] = [
    ("Treino A - Peito e tríceps", [
        ["Supino reto com barra", "4", "10-8", "90s", "Subir a carga"],
        ["Supino inclinado halteres", "3", "12", "60s", ""],
        ["Crucifixo na máquina", "3", "15", "45s", "Drop set"],
        ["Tríceps corda", "3", "12", "45s", ""],
        ["Tríceps testa", "3", "10", "60s", "Cadência 3010"],
    ]),
    ("Treino B - Costas e bíceps", [
        ["Puxada frontal", "4", "10", "90s", ""],
        ["Remada curvada", "4", "8-10", "90s", ""],
        ["Remada baixa", "3", "12", "60s", "Rest-pause"],
        ["Rosca direta", "3", "12", "60s", ""],
        ["Rosca martelo", "3", "12", "60s", ""],
    ]),
    ("Treino C - Pernas", [
        ["Agachamento livre", "4", "10", "120s", "Cadência 4010"],
        ["Leg press 45°", "4", "12", "90s", ""],
        ["Cadeira extensora", "3", "15", "45s", "Drop set"],
        ["Mesa flexora", "3", "12", "60s", ""],
        ["Panturrilha em pé", "4", "20", "30s", ""],
    ]),
]

func tabela(_ ctx: CGContext, _ t: Tabela, _ y: CGFloat) -> CGFloat {
    var y = y
    texto(ctx, t.titulo, 40, y, tamanho: 13, negrito: true)
    y += 24
    for (i, titulo) in ["Exercício", "Séries", "Reps", "Descanso", "Obs."].enumerated() {
        texto(ctx, titulo, colunas[i], y, negrito: true)
    }
    linhaDeGrade(ctx, y + 6)
    for linha in t.linhas {
        y += 20
        for (i, celula) in linha.enumerated() where !celula.isEmpty {
            texto(ctx, celula, colunas[i], y)
        }
        linhaDeGrade(ctx, y + 6)
    }
    return y + 40
}

let ficha01: [(CGContext) -> Void] = [{ ctx in
    texto(ctx, "Ficha de treino - Hipertrofia", 40, 50, tamanho: 16, negrito: true)
    texto(ctx, "Aluno: Rafael Exemplo Nogueira - (11) 90000-1111", 40, 72)
    var y: CGFloat = 108
    for t in planilha { y = tabela(ctx, t, y) }
}]

// MARK: - 02 texto corrido

let corrido: [[String]] = [
    ["# Segunda - peito e tríceps",
     "Segunda — peito e tríceps: supino reto 4x10-8, supino inclinado com halteres 3x12,",
     "crucifixo reto 3x15 e tríceps na polia 3x12. Descansar 60s entre as séries.",
     "No supino reto, segurar a descida e não tirar o quadril do banco."],
    ["# Quarta - costas e bíceps",
     "Quarta — costas e bíceps: puxada frontal 4x10, remada unilateral 3x12,",
     "pulldown com corda 3x15 e rosca direta 3x10. Descansar 90s na puxada.",
     "Manter o peito aberto nas remadas."],
    ["# Sexta - pernas",
     "Sexta — pernas: agachamento livre 4x8, leg press 45° 4x12, stiff 3x10 e",
     "panturrilha sentado 4x20. Aquecer os joelhos antes de começar."],
]

let ficha02: [(CGContext) -> Void] = [{ ctx in
    bloco(ctx, ["# Programa de treino da semana", ""] + corrido.flatMap { $0 + [""] })
}]

// MARK: - 04 app de personal

let aluna04 = [
    "Aluna: Marina Teste Vilela",
    "Tel: (31) 90000-2222   E-mail: marina.teste@exemplo.com",
    "CPF: 000.111.222-33",
]

let treinos04: [[String]] = [
    ["# Treino A - Inferiores",
     "1. Agachamento no Smith - 4x10 - descanso 90s",
     "2. Leg press 45° - 4x12 - descanso 90s",
     "3. Cadeira extensora - 3x15 - descanso 45s",
     "4. Cadeira abdutora - 3x20 - descanso 45s",
     "Obs: joelhos alinhados com os pés."],
    ["# Treino B - Superiores",
     "1. Puxada frente - 4x10 - descanso 60s",
     "2. Supino reto com halteres - 4x10 - descanso 60s",
     "3. Desenvolvimento com halteres - 3x12 - descanso 60s",
     "4. Elevação lateral - 3x15 - descanso 45s",
     "Obs: não balançar o tronco."],
    ["# Treino C - Glúteos e core",
     "1. Elevação pélvica - 4x12 - descanso 90s",
     "2. Stiff com barra - 3x10 - descanso 60s",
     "3. Mesa flexora - 3x12 - descanso 45s",
     "4. Prancha - 3x30\" - descanso 30s",
     "Obs: contrair o glúteo no topo."],
]

let ficha04: [(CGContext) -> Void] = treinos04.enumerated().map { i, treino in
    { ctx in
        bloco(ctx, aluna04, y: 40, passo: 14)
        bloco(ctx, treino, y: 130, passo: 22)
        texto(ctx, "Gerado por AppPersonal — página \(i + 1) de 3", 40, 812, tamanho: 9)
    }
}

// MARK: - 05 duas colunas

let colunaA = [
    "# Treino A",
    "Supino reto 4x10",
    "Supino inclinado 3x12",
    "Crucifixo 3x15",
    "Desenvolvimento 4x10",
    "Elevação lateral 3x15",
    "Tríceps pulley 3x12",
]
let colunaB = [
    "# Treino B",
    "Puxada frontal 4x10",
    "Remada baixa 3x12",
    "Remada cavalinho 3x10",
    "Rosca direta 4x10",
    "Rosca martelo 3x12",
    "Encolhimento 3x15",
]

let ficha05: [(CGContext) -> Void] = [{ ctx in
    texto(ctx, "Ficha em duas colunas", 40, 50, tamanho: 16, negrito: true)
    bloco(ctx, colunaA, x: 40, y: 100, passo: 22)
    bloco(ctx, colunaB, x: 320, y: 100, passo: 22)
}]

// MARK: - 07 aquecimento e cárdio

let ficha07: [(CGContext) -> Void] = [{ ctx in
    bloco(ctx, [
        "# Treino A - Corpo inteiro",
        "",
        "Aquecimento:",
        "Esteira 8 min em ritmo leve",
        "Mobilidade de ombros 2x15",
        "",
        "Musculação:",
        "Agachamento goblet 3x12",
        "Supino na máquina 3x12",
        "Remada sentada 3x12",
        "Ab??? in??? 3x?? (borrado)",
        "",
        "Cárdio:",
        "Bicicleta ergométrica 20 min",
        "",
        "# Observações gerais",
        "Beber água durante o treino.",
        "Descansar 60s entre as séries.",
        "Treinar 3 vezes por semana.",
    ])
}]

// MARK: - 09 sem treino

let ficha09: [(CGContext) -> Void] = [{ ctx in
    bloco(ctx, [
        "# Cardápio da semana",
        "",
        "Café da manhã: pão integral, ovos mexidos e mamão.",
        "Lanche da manhã: iogurte natural com aveia.",
        "Almoço: arroz, feijão, frango grelhado e salada.",
        "Lanche da tarde: banana e castanhas.",
        "Jantar: sopa de legumes com carne desfiada.",
        "Ceia: chá de camomila.",
    ], passo: 22)
}]

// MARK: - 08 escaneado

/// Gerador pseudoaleatório com semente fixa (SplitMix64).
struct Semente: RandomNumberGenerator {
    var estado: UInt64
    mutating func next() -> UInt64 {
        estado &+= 0x9E37_79B9_7F4A_7C15
        var z = estado
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}

/// Desenha o texto numa imagem cinza de 1280 px de largura, torta e com ruído, e devolve o JPEG.
func paginaEscaneada(_ linhas: [String], graus: CGFloat, semente: UInt64) -> Data {
    let largura = 1280
    let escala = CGFloat(largura) / pageSize.width
    let altura = Int((pageSize.height * escala).rounded())
    let ctx = CGContext(data: nil, width: largura, height: altura, bitsPerComponent: 8, bytesPerRow: largura,
                        space: CGColorSpaceCreateDeviceGray(),
                        bitmapInfo: CGImageAlphaInfo.none.rawValue)!
    ctx.setFillColor(gray: 0.95, alpha: 1)
    ctx.fill(CGRect(x: 0, y: 0, width: largura, height: altura))
    ctx.scaleBy(x: escala, y: escala)
    ctx.translateBy(x: pageSize.width / 2, y: pageSize.height / 2)
    ctx.rotate(by: graus * .pi / 180)
    ctx.translateBy(x: -pageSize.width / 2, y: -pageSize.height / 2)
    ctx.setFillColor(gray: 0.12, alpha: 1)
    bloco(ctx, linhas, x: 56, y: 90, passo: 26)

    var sorteio = Semente(estado: semente)
    let pixels = ctx.data!.bindMemory(to: UInt8.self, capacity: largura * altura)
    for i in 0..<(largura * altura) {
        let r = sorteio.next()
        var v = Int(pixels[i])
        if r % 6 == 0 { v += Int((r >> 8) % 19) - 9 }          // grão do papel
        if (r >> 32) % 2500 == 0 { v -= 110 }                    // pontos de sujeira
        pixels[i] = UInt8(max(0, min(255, v)))
    }
    let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
    return rep.representation(using: .jpeg, properties: [.compressionFactor: 0.8])!
}

let escaneadas = [
    paginaEscaneada([
        "# Treino A - Peito e ombros",
        "Aluna: Lia Modelo Prado - (41) 90000-3333",
        "",
        "Supino reto 4x10",
        "Supino inclinado 3x12",
        "Peck deck 3x15",
        "Desenvolvimento 4x10",
        "Elevação lateral 3x12",
        "",
        "Descanso de 60s entre as séries",
    ], graus: 1.4, semente: 80_001),
    paginaEscaneada([
        "# Treino B - Pernas",
        "",
        "Agachamento livre 4x8",
        "Leg press 45° 4x12",
        "Cadeira extensora 3x15",
        "Mesa flexora 3x12",
        "Panturrilha em pé 4x20",
    ], graus: -1.7, semente: 80_002),
]

let ficha08: [(CGContext) -> Void] = escaneadas.map { jpeg in
    { ctx in
        // A partir dos bytes JPEG, o CoreGraphics embute a imagem como DCTDecode.
        let imagem = CGImage(jpegDataProviderSource: CGDataProvider(data: jpeg as CFData)!,
                             decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
        ctx.draw(imagem, in: CGRect(origin: .zero, size: pageSize))
    }
}

// MARK: - 11 doze páginas

let ficha11: [(CGContext) -> Void] = (0..<12).map { i in
    { ctx in
        texto(ctx, "Programa longo - bloco \(i + 1)", 40, 50, tamanho: 16, negrito: true)
        let n = (i / 2) % 3
        if i % 2 == 0 {
            _ = tabela(ctx, planilha[n], 90)
        } else {
            bloco(ctx, corrido[n], y: 90)
        }
    }
}

// MARK: - Geração

func fichaTxt(_ pasta: String) -> [(CGContext) -> Void] {
    let conteudo = try! String(contentsOf: base.appendingPathComponent("\(pasta)/ficha.txt"), encoding: .utf8)
    return [{ ctx in bloco(ctx, conteudo.components(separatedBy: "\n")) }]
}

gerar(destino("01-planilha"), ficha01)
gerar(destino("02-texto-corrido"), ficha02)
gerar(destino("03-dias-semana"), fichaTxt("03-dias-semana"))
gerar(destino("04-app-personal"), ficha04)
gerar(destino("05-duas-colunas"), ficha05)
gerar(destino("06-abreviacoes"), fichaTxt("06-abreviacoes"))
gerar(destino("07-aquecimento-cardio"), ficha07)
gerar(destino("08-escaneado"), ficha08)
try! escaneadas[0].write(to: destino("08-escaneado", "pagina-1.jpg"))
gerar(destino("09-sem-treino"), ficha09)

guard let aberta = PDFDocument(url: destino("01-planilha")),
      aberta.write(to: destino("10-senha"), withOptions: [
          .userPasswordOption: "1234",
          .ownerPasswordOption: "dono-1234",
      ])
else { falhar("não gravou a ficha com senha") }

gerar(destino("11-doze-paginas"), ficha11)
print("PDFs gerados em \(base.path)")
