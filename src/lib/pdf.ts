import type { Documento } from "./documento";
import { formatoDataDocumento, identificacaoDocumento, alinhamentoIdentificacao, documentoSemDestinatario, usaIdentificacaoLivre, textoIdentificacao, assinantesFisicos } from "./documento";
import { dataHora, type ExtrasPDF } from "./assinaturas-eletronicas";
import { fontStyle, richBlocks, plainToRich, wrapRichParagraph, unirTrechos, type TextRun, type RichNode } from "./rich-text";
import signatureSeal from '@/assets/seii-signature-seal.png.asset.json';
import { identidadeAssinatura } from './signature-identity';
import { LEMA_ESTADUAL, GOVERNO_ESTADUAL, atribuicaoAssinatura, corrigirNome } from './document-identity';

async function loadImage(src: string): Promise<string> {
  const res = await fetch(src);
  const blob = await res.blob();
  return await new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.readAsDataURL(blob);
  });
}

export const HEADER: { texto: string; italico?: boolean }[] = [
  { texto: GOVERNO_ESTADUAL },
  { texto: `“${LEMA_ESTADUAL}”`, italico: true },
];

export async function gerarPDF(doc: Documento, salvar = true, extras: ExtrasPDF = {}) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const [brasao, seal, fontResponse] = await Promise.all([loadImage("/brand/governo.png"), loadImage(signatureSeal.url), fetch('/fonts/bookman-header.ttf')]);
  if (!fontResponse.ok) throw new Error('Não foi possível carregar a fonte do cabeçalho.');
  const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());
  let fontBinary = '';
  fontBytes.forEach(byte => { fontBinary += String.fromCharCode(byte); });
  pdf.addFileToVFS('bookman-header.ttf', btoa(fontBinary));
  pdf.addFont('bookman-header.ttf', 'bookman', 'bold');
  const W = 210, ML = 20, MR = 20, TW = W - ML - MR, BOTTOM = 280;
  const PT_MM = 25.4 / 72;
  const LH = 12 * PT_MM * 1.26;

  const header = () => {
    pdf.addImage(brasao, "PNG", 94, 8, 22, 25, undefined, "FAST");
    pdf.setFontSize(12);
    HEADER.forEach((l, i) => {
      pdf.setFont(l.italico ? 'times' : 'bookman', l.italico ? "italic" : "bold");
      pdf.text(l.texto, 105, 38 + i * 12 * PT_MM * 1.13, { align: "center" });
    });
  };
  header();
  let y = 53;
  const ensure = (h: number) => {
    if (y + h > BOTTOM) {
      const font = pdf.getFont();
      const size = pdf.getFontSize();
      pdf.addPage();
      header();
      pdf.setFont(font.fontName, font.fontStyle);
      pdf.setFontSize(size);
      y = 53;
    }
  };

  pdf.setFont("times", "bold");
  pdf.setFontSize(13);
  const identification = pdf.splitTextToSize(identificacaoDocumento(doc), TW) as string[];
  const identificationAlign = alinhamentoIdentificacao(doc);
  pdf.text(identification, identificationAlign === 'center' ? W / 2 : identificationAlign === 'right' ? W - MR : ML, y, { align: identificationAlign });
  y += identification.length * 6;
  if (doc.processo) {
    pdf.setFontSize(12);
    const tema = pdf.splitTextToSize(doc.processo.tema, TW) as string[];
    pdf.text(tema, W / 2, y, { align: "center" });
    y += tema.length * 6;
  }
  pdf.setFontSize(12);
  y += 6;
  const dataDocumento = formatoDataDocumento(doc);
  const imprimirData = () => {
    ensure(LH * 2);
    pdf.setFont("times", dataDocumento.negrito ? "bold" : "normal");
    pdf.setFontSize(12);
    const linhas = pdf.splitTextToSize(dataDocumento.texto, TW) as string[];
    for (const linha of linhas) { ensure(LH); pdf.text(linha, dataDocumento.alinhamento === "center" ? W / 2 : dataDocumento.alinhamento === "right" ? W - MR : ML, y, { align: dataDocumento.alinhamento }); y += LH; }
    y += LH * 0.7;
    pdf.setFont("times", "normal");
  };

  const justifiedLine = (line: string, x: number, width: number) => {
    const words = line.trim().split(/\s+/);
    if (words.length < 2) { pdf.text(line, x, y); return; }
    const total = words.reduce((sum, word) => sum + pdf.getTextWidth(word), 0);
    const gap = (width - total) / (words.length - 1);
    let cursor = x;
    words.forEach((word) => {
      pdf.text(word, cursor, y);
      cursor += pdf.getTextWidth(word) + gap;
    });
  };

  const labelLine = (label: string, value: string, justify = false) => {
    pdf.setFont("times", "bold");
    const lw = pdf.getTextWidth(label + " ");
    pdf.setFont("times", "normal");
    const words = value.trim().split(/\s+/);
    let first = "";
    while (words.length) {
      const word = words[0];
      if (word === undefined || pdf.getTextWidth(first ? first + " " + word : word) > TW - lw) break;
      first = first ? first + " " + word : word;
      words.shift();
    }
    const rest: string[] = words.length ? pdf.splitTextToSize(words.join(" "), TW) : [];
    ensure(LH);
    pdf.setFont("times", "bold");
    pdf.text(label, ML, y);
    pdf.setFont("times", "normal");
    if (justify && rest.length) justifiedLine(first, ML + lw, TW - lw);
    else pdf.text(first, ML + lw, y);
    y += LH;
    rest.forEach((ln, i) => {
      ensure(LH);
      if (justify && i < rest.length - 1) justifiedLine(ln, ML, TW);
      else pdf.text(ln, ML, y);
      y += LH;
    });
  };

  const formattedParagraphs = (content: RichNode, identification = false) => {
    const measure = (run: TextRun) => { if (run.indent) return run.indent * 12.5; pdf.setFont('times', fontStyle(run)); pdf.setFontSize(run.fontSize ?? 12); const width = pdf.getTextWidth(run.text); pdf.setFontSize(12); return width; };
    for (const block of richBlocks(content)) {
      const left = ML + block.indent * 12.5, width = TW - block.indent * 12.5;
      for (const line of wrapRichParagraph(block.runs, width, measure)) {
        const lineSize = Math.max(12, ...line.runs.map(run => run.fontSize ?? 12));
        const lh = lineSize * PT_MM * (identification ? 1.26 : block.lineSpacing);
        ensure(lh);
        const naturalWidth = line.runs.reduce((sum, run) => sum + measure(run), 0);
        const spaces = line.runs.filter(run => run.text === ' ').length;
        const extra = !identification && block.align === 'justify' && line.justify && spaces ? Math.max(0, (width - naturalWidth) / spaces) : 0;
        let x = !identification && block.align === 'center' ? left + (width - naturalWidth) / 2 : !identification && block.align === 'right' ? left + width - naturalWidth : left;
        // Natural lines must keep literal spaces in a single text operation.
        // Separate space-only operations can disappear in PDF viewers/extractors.
        for (const run of extra ? line.runs : unirTrechos(line.runs)) {
          pdf.setFont('times', fontStyle(run)); pdf.setFontSize(run.fontSize ?? 12);
          const runWidth = run.indent ? run.indent * 12.5 : pdf.getTextWidth(run.text) + (run.text === ' ' ? extra : 0);
          if (run.text) pdf.text(run.text, x, y);
          if (run.underline) { pdf.setLineWidth(0.2); pdf.line(x, y + 0.7, x + runWidth, y + 0.7); }
          x += runWidth;
        }
        pdf.setFontSize(12); y += lh;
      }
      if (!block.runs.length) { ensure(LH); y += LH; }
      if (!identification) y += LH * 0.7;
    }
    pdf.setFont('times', 'normal');
  };

  pdf.setFontSize(12);
  // The date sits above the recipient block (stored value keeps its legacy key).
  if (dataDocumento.separada && dataDocumento.posicao === "acimaAssunto") imprimirData();
  if (usaIdentificacaoLivre(doc.tipo)) {
    if (textoIdentificacao(doc).trim()) {
      formattedParagraphs(doc.identificacaoFormatada ?? plainToRich(textoIdentificacao(doc)), true);
      y += LH * 0.7;
    }
  } else if (!documentoSemDestinatario(doc.tipo)) {
    labelLine("Para:", doc.para, true);
    labelLine("De:", doc.de, true);
    y += LH * 0.7;
  }
  if (doc.assunto.trim()) {
    if (documentoSemDestinatario(doc.tipo)) {
      pdf.setFont('times', 'bold');
      const tema = pdf.splitTextToSize(doc.assunto, TW) as string[];
      for (const line of tema) { ensure(LH); pdf.text(line, W / 2, y, { align: 'center' }); y += LH; }
      pdf.setFont('times', 'normal');
    } else labelLine("Assunto:", doc.assunto, true);
    y += LH * 0.7;
  }

  const paragraph = (text: string) => {
    pdf.setFont("times", "normal");
    const lines: string[] = pdf.splitTextToSize(text, TW);
    lines.forEach((ln, i) => {
      ensure(LH);
      if (i < lines.length - 1) justifiedLine(ln, ML, TW);
      else pdf.text(ln, ML, y);
      y += LH;
    });
    y += LH * 0.7;
  };

  if (doc.vocativo.trim()) paragraph(doc.vocativo.trim());
  if (doc.corpoFormatado) {
    formattedParagraphs(doc.corpoFormatado);
  } else doc.corpo
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .forEach(paragraph);

  const itens = doc.lista.filter((p) => p.nome.trim());
  if (itens.length) {
    ensure(LH * 2);
    pdf.setFont("times", "bold");
    pdf.text(`${doc.tituloLista || "Participantes"}:`, ML, y);
    y += LH;
    pdf.setFont("times", "normal");
    itens.forEach((p) => {
      const lines: string[] = pdf.splitTextToSize(p.funcao.trim() ? `${p.nome.trim()} – ${p.funcao.trim()}` : p.nome.trim(), TW - 2);
      lines.forEach((ln, i) => {
        ensure(LH);
        if (i < lines.length - 1) justifiedLine(ln, ML + 1, TW - 2);
        else pdf.text(ln, ML + 1, y);
        y += LH;
      });
    });
    y += LH * 0.7;
  }

  const imagem = (f: { src: string; legenda: string; largura: number; altura: number }, rotulo: string, maxH: number) => {
    const ratio = Math.min(TW * 0.8 / f.largura, maxH / f.altura);
    const w = f.largura * ratio, h = f.altura * ratio;
    ensure(h + 6);
    pdf.addImage(f.src, "JPEG", (W - w) / 2, y, w, h, undefined, "FAST");
    y += h + 4;
    const cap = [rotulo, f.legenda].filter(Boolean).join(" – ");
    if (cap) { pdf.setFont("times", "italic"); pdf.setFontSize(10); pdf.text(cap, W / 2, y, { align: "center" }); pdf.setFontSize(12); y += 5; }
  };
  (doc.fotos ?? []).forEach((f) => imagem(f, "", 90));

  if (doc.fecho.trim()) paragraph(doc.fecho.trim());

  if (dataDocumento.separada && dataDocumento.posicao === "final") imprimirData();

  if (doc.anexos?.length) {
    ensure(LH * 2); pdf.setFont('times', 'bold'); pdf.setFontSize(12); pdf.text('Anexos', ML, y); y += LH;
    doc.anexos.forEach((f, i) => imagem(f, `Anexo ${i + 1}`, 160));
  }

  y += 6;

  // Use the original supplied seal and a ruled, black Times signature block.
  const stampLines = (text: string) => {
    const prefix = 'Documento assinado eletronicamente por ';
    const end = text.indexOf(', em ', prefix.length);
    const runs: TextRun[] = end > 0 ? [
      { text: prefix, bold: false, italic: false, underline: false },
      { text: text.slice(prefix.length, end), bold: true, italic: false, underline: false },
      { text: text.slice(end), bold: false, italic: false, underline: false },
    ] : [{ text, bold: false, italic: false, underline: false }];
    pdf.setFontSize(10);
    return wrapRichParagraph(runs, TW - 30, run => {
      pdf.setFont('times', fontStyle(run));
      return run.text === ' ' ? Math.max(1.2, pdf.getTextWidth(' ')) : pdf.getTextWidth(run.text);
    });
  };
  const stampHeight = (text: string) => Math.max(26, stampLines(text).length * 4.5 + 8);
  const carimbo = (text: string, top: number) => {
    const lines = stampLines(text);
    const h = Math.max(26, lines.length * 4.5 + 8);
    pdf.setTextColor(0, 0, 0);
    pdf.setDrawColor(160, 160, 160);
    pdf.setLineWidth(0.2);
    pdf.line(ML, top, W - MR, top);
    pdf.line(ML, top + h, W - MR, top + h);
    pdf.addImage(seal, 'PNG', ML + 1, top + (h - 18) / 2, 26.5, 18);
    lines.forEach((line, i) => {
      let x = ML + 30;
      unirTrechos(line.runs).forEach(run => {
        pdf.setFont('times', fontStyle(run));
        pdf.text(run.text, x, top + (h - lines.length * 4.5) / 2 + 3.5 + i * 4.5);
        x += pdf.getTextWidth(run.text);
      });
    });
    pdf.setDrawColor(0, 0, 0);
    return h;
  };
  const qr = extras.verificarUrl ? await (await import("qrcode")).toDataURL(extras.verificarUrl, { margin: 0, width: 240 }) : null;
  const blocoQR = (top: number) => {
    if (!qr || !extras.verificarUrl) return;
    pdf.addImage(qr, "PNG", ML + 1, top + 2, 15, 15);
    pdf.setFont("times", "normal");
    pdf.setFontSize(9);
    const code = new URL(extras.verificarUrl).pathname.split('/').filter(Boolean).pop() ?? '';
    const lines = pdf.splitTextToSize(`A autenticidade do documento pode ser conferida no endereço ${extras.verificarUrl}, informando o código verificador ${code}.`, TW - 21) as string[];
    pdf.text(lines, ML + 21, top + 6, { lineHeightFactor: 1.2 });
    pdf.setDrawColor(160, 160, 160);
    pdf.line(ML, top + 20, W - MR, top + 20);
    pdf.setDrawColor(0, 0, 0);
  };

  if (doc.assinaturaModo === 'fisica') {
    const assinantes = assinantesFisicos(doc);
    if (assinantes.length) {
      y += 5;
      for (const assinante of assinantes) {
        ensure(30);
        y += 15;
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.25);
        pdf.line(W / 2 - 62, y, W / 2 + 62, y);
        pdf.setFont('times', 'bold');
        pdf.setFontSize(11);
        const nome = pdf.splitTextToSize(assinante.nome.toLocaleUpperCase('pt-BR'), 124) as string[];
        pdf.text(nome, W / 2, y + 5, { align: 'center' });
        y += nome.length * 5;
        if (assinante.funcao.trim()) {
          pdf.setFont('times', 'normal');
          const funcao = pdf.splitTextToSize(assinante.funcao, 124) as string[];
          pdf.text(funcao, W / 2, y, { align: 'center' });
          y += funcao.length * 5;
        }
        y += 4;
      }
    }
  } else {
    if (extras.emitidoEm && !extras.assinaturas?.some(a => a.gestora.startsWith('emissor:') && a.assinadoEm)) {
      const { data, hora } = dataHora(extras.emitidoEm);
      pdf.setFontSize(12);
      y += 8;
      const text = `Documento assinado eletronicamente por ${corrigirNome(doc.assinante).toUpperCase()}, ${doc.cargo}, em ${data}, às ${hora}, ${atribuicaoAssinatura(extras.atribuicoes?.['emissor'])}.`;
      ensure(stampHeight(text));
      y += carimbo(text, y);
    }

    const outras = extras.assinaturas?.filter(a => a.assinadoEm).map(identidadeAssinatura) ?? [];
    for (const a of outras) {
      if (!a.assinadoEm) continue;
      const {data,hora} = dataHora(a.assinadoEm);
      const text = `Documento assinado eletronicamente por ${a.nome}, ${a.cargo ?? ""}, em ${data}, às ${hora}, ${atribuicaoAssinatura(extras.atribuicoes?.[a.gestora])}.`;
      pdf.setFontSize(9);
      ensure(stampHeight(text)+3);
      y += carimbo(text,y)+3;
    }
  }
  const comentarios = (extras.assinaturas ?? [])
    .filter(a => a.assinadoEm && a.observacoes?.trim())
    .map(a => ({ nome: identidadeAssinatura(a).nome, texto: a.observacoes.trim() }));
  if (comentarios.length) {
    y += 4;
    pdf.setFontSize(10);
    ensure(LH * 2);
    pdf.setFont("times", "bold");
    pdf.text("Comentários dos assinantes:", ML, y);
    y += 5;
    comentarios.forEach(c => {
      pdf.setFont("times", "normal");
      const lines = pdf.splitTextToSize(`${c.nome}: ${c.texto}`, TW) as string[];
      lines.forEach(ln => { ensure(5); pdf.text(ln, ML, y); y += 4.5; });
      y += 1.5;
    });
  }
  if (qr) { y += 4; ensure(23); blocoQR(y); }

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(0, 0, 0);
    pdf.text("DOC.SEII.CEMXXXIII", ML, 292);
    pdf.text(`Página ${i} de ${pages}`, W - MR, 292, { align: "right" });
  }

  const nome = `${doc.tipo.toUpperCase().replace(/[^A-Z]/gi, "_")}_${String(doc.numero).padStart(3, "0")}_${doc.ano}.pdf`;
  if (salvar) {
    // jsPDF's saver handles Safari's Blob-download fallback and keeps the
    // download URL alive long enough for the browser to finish saving it.
    await pdf.save(nome, { returnPromise: true });
  }
  return pdf;
}
