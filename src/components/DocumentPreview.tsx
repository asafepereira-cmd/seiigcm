import { formatoDataDocumento, identificacaoDocumento, alinhamentoIdentificacao, documentoSemDestinatario, usaIdentificacaoLivre, textoIdentificacao, assinantesFisicos, type Documento } from "@/lib/documento";
import { richBlocks, plainToRich } from "@/lib/rich-text";
import { RichTextEditor } from './RichTextEditor';
import { DocumentHeader } from './DocumentHeader';
export function DocumentPreview({ doc, onChange, toolbarHost = null }: { doc: Documento; onChange?: (doc: Documento) => void; toolbarHost?: HTMLElement | null }) {
  const field = (key: "assunto" | "vocativo" | "fecho" | "para" | "de" | "dataTexto", label: string, value = doc[key] ?? "") => <textarea aria-label={label} rows={Math.max(1, value.split("\n").length)} className="block w-full resize-none border-0 bg-transparent p-0 font-inherit text-inherit outline-none focus:outline-1 focus:outline-dashed focus:outline-border" value={value} onChange={e => onChange?.({ ...doc, [key]: e.target.value })} />;
  const data = formatoDataDocumento(doc);
  const linhaData = <div className="mt-3" style={{ textAlign: data.alinhamento, fontWeight: data.negrito ? "bold" : "normal" }}>{onChange ? field("dataTexto", "Data na folha", data.texto) : data.texto}</div>;
  const paras = doc.corpo.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <div aria-label="Prévia do documento" className={`${onChange ? "document-editor-sheet" : ""} document-preview aspect-[210/297] w-full overflow-auto rounded-sm bg-paper p-[6%] font-[Times_New_Roman,serif] text-[10px] text-paper-ink shadow-paper lg:text-[11px]`}>
      <DocumentHeader />
      <p className="mt-4 text-[1.1em] font-bold break-words" style={{ textAlign: alinhamentoIdentificacao(doc) }}>{identificacaoDocumento(doc)}</p>
      {doc.processo && <p className="mt-1 text-center font-bold break-words">{doc.processo.tema}</p>}
      {data.separada && data.posicao === "acimaAssunto" && linhaData}
      {onChange ? <>
        {usaIdentificacaoLivre(doc.tipo) ? <div className="mt-3"><RichTextEditor inline basic toolbarHost={toolbarHost} text={textoIdentificacao(doc)} content={doc.identificacaoFormatada} onChange={(identificacao, identificacaoFormatada) => onChange({ ...doc, identificacao, identificacaoFormatada })} /></div> : !documentoSemDestinatario(doc.tipo) && <div className="mt-3">{field('para', 'Destinatário na folha')}{field('de', 'Remetente na folha')}</div>}
        <div className={`mt-2 ${documentoSemDestinatario(doc.tipo) ? 'text-center font-bold' : 'text-justify'}`}>{doc.assunto.trim() && !documentoSemDestinatario(doc.tipo) && <b>Assunto:</b>}{field('assunto', 'Assunto na folha')}</div>
        {!documentoSemDestinatario(doc.tipo) && <div className="mt-2">{field('vocativo', 'Vocativo na folha')}</div>}
        <div className="mt-2"><RichTextEditor inline toolbarHost={toolbarHost} text={doc.corpo} content={doc.corpoFormatado} onChange={(corpo, corpoFormatado) => onChange({ ...doc, corpo, corpoFormatado })} /></div>
      </> : <>
        {usaIdentificacaoLivre(doc.tipo) ? textoIdentificacao(doc).trim() && <div className="mt-3">{richBlocks(doc.identificacaoFormatada ?? plainToRich(textoIdentificacao(doc))).map((b, i) => <p key={i} className="whitespace-pre-line text-left">{b.runs.map((run, j) => <span key={j} className={`${run.bold ? 'font-bold' : ''} ${run.underline ? 'underline' : ''}`}>{run.text}</span>)}</p>)}</div> : !documentoSemDestinatario(doc.tipo) && <><p className="mt-3 text-justify"><b>Para:</b> {doc.para}</p><p className="text-justify"><b>De:</b> {doc.de}</p></>}
        {doc.assunto.trim() && (documentoSemDestinatario(doc.tipo) ? <p className="mt-3 text-center font-bold break-words">{doc.assunto}</p> : <p className="mt-2 text-justify"><b>Assunto:</b> {doc.assunto}</p>)}
        {doc.vocativo && <p className="mt-2 text-justify">{doc.vocativo}</p>}
        {doc.corpoFormatado ? richBlocks(doc.corpoFormatado).map((b, i) => <p key={i} className="mt-2 min-h-[1em] whitespace-pre-line" style={{ textAlign: b.align, paddingLeft: `${b.indent * 1.25}cm`, lineHeight: b.lineSpacing }}>{b.runs.map((run, j) => run.indent ? <span key={j} className="inline-block" style={{ width: `${run.indent * 2.95}em` }} /> : <span key={j} className={`${run.bold ? "font-bold" : ""} ${run.italic ? "italic" : ""} ${run.underline ? "underline" : ""}`} style={run.fontSize ? { fontSize: `${run.fontSize / 12}em` } : undefined}>{run.text}</span>)}</p>) : paras.map((p, i) => <p key={i} className="mt-2 text-justify">{p}</p>)}
      </>}
      {doc.fotos?.map((f, i) => <figure key={i} className="mt-2 text-center"><img src={f.src} alt={f.legenda || "Foto"} className="mx-auto max-h-[40%] max-w-[80%]" />{f.legenda && <figcaption className="text-[0.85em] italic">{f.legenda}</figcaption>}</figure>)}
      {onChange ? <div className="mt-2 text-justify">{field("fecho", "Fecho na folha")}</div> : doc.fecho && <p className="mt-2 text-justify">{doc.fecho}</p>}
      {data.separada && data.posicao === "final" && linhaData}
      {!!doc.anexos?.length && <><p className="mt-4 font-bold">Anexos</p>{doc.anexos.map((f, i) => <figure key={i} className="mt-2 text-center"><img src={f.src} alt={f.legenda || `Anexo ${i + 1}`} className="mx-auto max-w-[80%]" /><figcaption className="text-[0.85em]">Anexo {i + 1}{f.legenda ? ` – ${f.legenda}` : ""}</figcaption></figure>)}</>}
      {doc.assinaturaModo === 'fisica' && <section className="mt-5 space-y-5" aria-label="Assinaturas físicas">{assinantesFisicos(doc).map((assinante, index) => <div key={`${assinante.nome}-${index}`} className="mx-auto w-[75%] text-center"><div className="border-b border-paper-ink pt-5" /><p className="mt-1 break-words font-bold uppercase">{assinante.nome}</p>{assinante.funcao && <p className="break-words">{assinante.funcao}</p>}</div>)}</section>}
    </div>
  );
}
