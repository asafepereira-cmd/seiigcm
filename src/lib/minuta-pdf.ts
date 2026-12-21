import { dataMinuta } from './modelos-minuta';
import { fontStyle, plainToRich, richBlocks, unirTrechos, wrapRichParagraph, type TextRun } from './rich-text';
import { GOVERNO_ESTADUAL, LEMA_ESTADUAL } from './document-identity';
import type { MinutaFisica } from './minutas';

async function imagemBase64(src: string) {
  const resposta = await fetch(src);
  if (!resposta.ok) throw new Error('Não foi possível carregar o brasão.');
  const blob = await resposta.blob();
  return new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.readAsDataURL(blob); });
}

export async function gerarMinutaPDF(minuta: MinutaFisica, salvar = true) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const [brasao, fonteResposta] = await Promise.all([imagemBase64('/brand/governo.png'), fetch('/fonts/bookman-header.ttf')]);
  if (!fonteResposta.ok) throw new Error('Não foi possível carregar a fonte do cabeçalho.');
  const bytes = new Uint8Array(await fonteResposta.arrayBuffer());
  let binario = ''; bytes.forEach(byte => { binario += String.fromCharCode(byte); });
  pdf.addFileToVFS('bookman-header.ttf', btoa(binario)); pdf.addFont('bookman-header.ttf', 'bookman', 'bold');
  const largura = 170, esquerda = 20, centro = 105, limite = 278, alturaLinha = 12 * 25.4 / 72 * (minuta.espacamento ? minuta.espacamento * 1.1 : 1.26);
  let y = 53;
  const cabecalho = () => {
    pdf.addImage(brasao, 'PNG', 94, 8, 22, 25, undefined, 'FAST');
    pdf.setFont('bookman', 'bold'); pdf.setFontSize(12); pdf.text(GOVERNO_ESTADUAL, centro, 38, { align: 'center' });
    pdf.setFont('times', 'italic'); pdf.text(`“${LEMA_ESTADUAL}”`, centro, 43, { align: 'center' });
  };
  const garantir = (altura: number) => { if (y + altura > limite) { pdf.addPage(); cabecalho(); y = 53; } };
  cabecalho();
  pdf.setFont('times', 'normal'); pdf.setFontSize(12);
  const escreverData = () => { garantir(12); pdf.setFont('times', minuta.dataNegrito ? 'bold' : 'normal'); const align = minuta.dataAlinhamento ?? 'right'; pdf.text(dataMinuta(minuta), align === 'left' ? esquerda : align === 'center' ? centro : 190, y, { align }); y += 12; };
  if (minuta.dataPosicao !== 'final') escreverData();
  pdf.setFont('times', 'bold');
  pdf.splitTextToSize(minuta.somenteTitulo ? minuta.titulo : `MINUTA PARA ASSINATURA FÍSICA\n${minuta.titulo}`, largura).forEach((linha: string) => { garantir(7); pdf.text(linha, centro, y, { align: 'center' }); y += 6; });
  y += 4;
  const measure = (run: TextRun) => { if (run.indent) return run.indent * 8; pdf.setFont('times', fontStyle(run)); pdf.setFontSize(run.fontSize ?? 12); return pdf.getTextWidth(run.text); };
  for (const block of richBlocks(minuta.conteudoFormatado ?? plainToRich(minuta.conteudo))) {
    const left = esquerda + block.indent * 8, width = largura - block.indent * 8;
    const align = minuta.conteudoFormatado ? block.align : minuta.alinhamento ?? 'justify';
    for (const line of wrapRichParagraph(block.runs, width, measure)) {
      const lh = Math.max(12, ...line.runs.map(r => r.fontSize ?? 12)) * 25.4 / 72 * (minuta.conteudoFormatado ? block.lineSpacing : minuta.espacamento ? minuta.espacamento * 1.1 : block.lineSpacing);
      garantir(lh);
      const natural = line.runs.reduce((sum, run) => sum + measure(run), 0);
      const spaces = line.runs.filter(r => r.text === ' ').length;
      const extra = align === 'justify' && line.justify && spaces ? Math.max(0, (width - natural) / spaces) : 0;
      let x = align === 'center' ? left + (width - natural) / 2 : align === 'right' ? left + width - natural : left;
      // Keep names and their literal spaces together; never shrink text to fit.
      for (const run of extra ? line.runs : unirTrechos(line.runs)) {
        const w = measure(run);
        if (run.text) pdf.text(run.text, x, y);
        if (run.underline) pdf.line(x, y + 0.7, x + w, y + 0.7);
        x += w + (run.text === ' ' ? extra : 0);
      }
      y += lh;
    }
    y += alturaLinha * 0.6;
  }
  pdf.setFontSize(12);
  if (minuta.dataPosicao === 'final') escreverData();
  const paginas = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    pdf.setPage(pagina); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7);
    pdf.text('MINUTA.SEII.CEMXXXIII — SEM NUMERAÇÃO OFICIAL', esquerda, 292);
    pdf.text(`Página ${pagina} de ${paginas}`, 190, 292, { align: 'right' });
  }
  if (salvar) await pdf.save(`MINUTA_${minuta.titulo.replace(/[^A-Z0-9]+/gi, '_').slice(0, 70)}.pdf`, { returnPromise: true });
  return pdf;
}
