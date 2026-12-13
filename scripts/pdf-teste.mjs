// Gera um PDF fictício de 5 páginas para os testes: 3 com texto, 1 só com desenho e 1 com a imagem de um texto
// (simula página digitalizada, para o OCR).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { readFileSync, writeFileSync } from 'node:fs'

export async function gerarPdfTeste(destino) {
  const pdf = await PDFDocument.create()
  pdf.setTitle('Artigo fictício para testes')
  const font = await pdf.embedFont(StandardFonts.TimesRoman)
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const paragrafos = [
    [
      'Inteligência artificial e poder estatal',
      'Este artigo fictício analisa como a inteligência artificial se relaciona ao poder dos Estados.',
      'O poder estatal é aqui entendido como a capacidade de um Estado de formular e implementar',
      'seus objetivos, mobilizando recursos materiais, tecnológicos e institucionais.',
      'Nesse sentido, a IA pode ser vista como um multiplicador de capacidades.'
    ],
    [
      'Evidências recentes',
      'Entre 2020 e 2025, observou-se um crescimento significativo dos investimentos públicos',
      'em pesquisa em IA, com destaque para Estados Unidos, China e União Europeia.',
      'Esse movimento reforça a ideia de que a IA passou a integrar a agenda de segurança.'
    ],
    [
      'Conclusões',
      'A capacidade derivada da IA só se converte em poder efetivo quando acompanhada',
      'por instituições robustas que orientem seu desenvolvimento e uso de forma estratégica.'
    ]
  ]
  for (const linhas of paragrafos) {
    const page = pdf.addPage([595, 842])
    let y = 760
    linhas.forEach((l, i) => {
      page.drawText(l, { x: 72, y, size: i === 0 ? 18 : 12, font: i === 0 ? bold : font, color: rgb(0, 0, 0) })
      y -= i === 0 ? 36 : 20
    })
  }
  // Página "digitalizada": só desenho, sem texto selecionável.
  const scan = pdf.addPage([595, 842])
  for (let i = 0; i < 8; i++) {
    scan.drawRectangle({ x: 72, y: 740 - i * 22, width: 420 - (i % 3) * 60, height: 9, color: rgb(0.25, 0.25, 0.25) })
  }
  // Página digitalizada com texto (imagem): o OCR deve reconhecer as frases.
  const img = await pdf.embedPng(readFileSync(new URL('./fixtures/pagina-digitalizada.png', import.meta.url)))
  const scan2 = pdf.addPage([595, 842])
  const h = (595 * img.height) / img.width
  scan2.drawImage(img, { x: 0, y: 842 - h, width: 595, height: h })
  writeFileSync(destino, await pdf.save())
  return destino
}
