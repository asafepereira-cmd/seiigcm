import { DocumentHeader } from './DocumentHeader';
import { dataMinuta } from '@/lib/modelos-minuta';
import { plainToRich, richBlocks } from '@/lib/rich-text';
import type { MinutaFisica } from '@/lib/minutas';

export function MinutaFisicaPreview({ minuta }: { minuta: MinutaFisica }) {
  const data = <p className="mt-4" style={{ textAlign: minuta.dataAlinhamento ?? 'right', fontWeight: minuta.dataNegrito ? 'bold' : 'normal' }}>{dataMinuta(minuta)}</p>;
  return <div aria-label="Prévia da minuta para assinatura física" className="document-preview aspect-[210/297] w-full overflow-auto rounded-sm bg-paper p-[6%] font-[Times_New_Roman,serif] text-[10px] text-paper-ink shadow-paper lg:text-[11px]">
    <DocumentHeader />
    {minuta.dataPosicao !== 'final' && data}
    {!minuta.somenteTitulo && <p className="mt-5 text-center text-[0.9em] font-bold">MINUTA PARA ASSINATURA FÍSICA</p>}
    <h2 className={`${minuta.somenteTitulo ? 'mt-5' : 'mt-1'} text-center font-bold`}>{minuta.titulo}</h2>
    <div className="mt-5">{richBlocks(minuta.conteudoFormatado ?? plainToRich(minuta.conteudo)).map((block, i) => <p key={i} className="mb-3 whitespace-pre-wrap" style={{ textAlign: minuta.conteudoFormatado ? block.align : minuta.alinhamento ?? 'justify', marginLeft: `${block.indent * 8}mm`, lineHeight: minuta.conteudoFormatado ? block.lineSpacing : minuta.espacamento ? minuta.espacamento * 1.1 : block.lineSpacing }}>{block.runs.map((r, j) => <span key={j} style={{ ...(r.indent ? { display: 'inline-block', width: `${r.indent * 8}mm` } : {}), fontWeight: r.bold ? 'bold' : 'normal', fontStyle: r.italic ? 'italic' : 'normal', textDecoration: r.underline ? 'underline' : 'none', ...(r.fontSize ? { fontSize: `${r.fontSize / 12}em` } : {}) }}>{r.text}</span>)}</p>)}</div>
    {minuta.dataPosicao === 'final' && data}
    <p className="mt-5 text-center font-sans text-[0.75em]">MINUTA.SEII.CEMXXXIII — SEM NUMERAÇÃO OFICIAL</p>
  </div>;
}
