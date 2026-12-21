import { useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, Download, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Editor } from '@tiptap/core';
import { RichTextEditor } from '@/components/RichTextEditor';
import { MinutaFisicaPreview } from '@/components/MinutaFisicaPreview';
import { MotivoDialog, type PedidoMotivo } from '@/components/MotivoDialog';
import { excluirModeloMinuta, listarModelosMinuta, salvarModeloMinuta } from '@/lib/modelos-minuta.functions';
import { chaveCampo, codigoModelo, ESPACAMENTOS_MODELO, preencherModelo, proximoNumeroModelo, renomearTag, ROTULOS_TIPO_CAMPO, TIPOS_CAMPO_MODELO, type ModeloMinuta, type TipoCampoModelo } from '@/lib/modelos-minuta';
import { gerarMinutaPDF } from '@/lib/minuta-pdf';
import { hojeISO } from '@/lib/documento';

type Rascunho = Omit<ModeloMinuta, 'id'> & { id?: string };
const selectClass = 'h-9 w-full rounded-md border bg-card px-2 text-sm';

/** Numbered draft models: everyone fills and exports them, the administrator creates and edits. */
export function MinutaModels() {
  const listar = useServerFn(listarModelosMinuta);
  const excluir = useServerFn(excluirModeloMinuta);
  const queryClient = useQueryClient();
  const { data, isPending, isError } = useQuery({ queryKey: ['modelos-minuta'], queryFn: () => listar(), refetchInterval: 20_000, refetchOnWindowFocus: 'always' });
  const [uso, setUso] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [pedido, setPedido] = useState<PedidoMotivo | null>(null);
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ['modelos-minuta'] });
  const modelos = data?.modelos ?? [];
  const emUso = modelos.find(m => m.id === uso);

  if (rascunho) return <ModelStudio inicial={rascunho} onClose={() => setRascunho(null)} onSaved={() => { setRascunho(null); void atualizar(); }} />;
  if (emUso) return <ModelFill modelo={emUso} onClose={() => setUso(null)} />;

  return <section>
    <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <p className="min-w-0 text-sm text-muted-foreground">Escolha um modelo, preencha o formulário e gere o documento.</p>
      {data?.admin && <Button className="shrink-0" aria-label="Criar novo modelo" onClick={() => setRascunho({ numero: proximoNumeroModelo(modelos), titulo: '', campos: [], texto: '', configuracao: { espacamento: 1.15, alinhamento: 'justify', assinaturas: [] } })}><Plus className="h-4 w-4" />Novo modelo</Button>}
    </div>
    {isPending ? <p className="py-10 text-center">Carregando modelos…</p> : isError ? <p className="py-10 text-center text-destructive">Não foi possível carregar os modelos.</p> : !modelos.length ? <p className="py-10 text-center text-muted-foreground">Nenhum modelo criado ainda.</p> :
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{modelos.map(m => <li key={m.id} className="flex flex-col rounded-lg border bg-card p-4 text-card-foreground">
        <p className="font-mono text-sm text-muted-foreground">{codigoModelo(m.numero)}</p>
        <h3 className="mt-1 flex-1 font-semibold">{m.titulo.toUpperCase()}</h3>
        <p className="mt-2 text-xs text-muted-foreground">{m.campos.length} campo(s) no formulário</p>
        <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={() => setUso(m.id)}>Preencher</Button>
          {data?.admin && <><Button size="sm" variant="outline" onClick={() => setRascunho(m)}><Pencil className="h-4 w-4" />Editar</Button><Button size="icon" variant="outline" className="h-8 w-8 text-destructive" aria-label={`Excluir modelo ${codigoModelo(m.numero)}`} onClick={() => setPedido({ titulo: `Excluir o modelo ${codigoModelo(m.numero)}?`, confirmar: async motivo => { await excluir({ data: { id: m.id, motivo } }); toast.success('Modelo excluído.'); await atualizar(); } })}><Trash2 className="h-4 w-4" /></Button></>}
        </div>
      </li>)}</ul>}
    <MotivoDialog pedido={pedido} onClose={() => setPedido(null)} />
  </section>;
}

function ModelFill({ modelo, onClose }: { modelo: ModeloMinuta; onClose: () => void }) {
  const [valores, setValores] = useState<Record<string, string>>({});
  const [data, setData] = useState(hojeISO());
  const [busy, setBusy] = useState(false);
  const minuta = preencherModelo(modelo, valores, data);
  return <section>
    <Button variant="ghost" size="sm" className="mb-3" onClick={onClose}><ArrowLeft className="h-4 w-4" />Voltar aos modelos</Button>
    <div className="grid gap-6 lg:grid-cols-2">
      <form className="space-y-3 rounded-lg border bg-card p-4 text-card-foreground" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await gerarMinutaPDF(minuta); toast.success('PDF gerado.'); } catch { toast.error('Não foi possível gerar o PDF.'); } finally { setBusy(false); } }}>
        <h2 className="font-semibold">{modelo.titulo.toUpperCase()}</h2>
        {modelo.campos.map(c => <div key={c.chave} className="space-y-1.5"><Label htmlFor={`campo-${c.chave}`} className="text-xs">{c.rotulo}</Label>
          {c.tipo === 'textoLongo' ? <textarea className="w-full rounded-md border bg-card p-2 text-card-foreground" id={`campo-${c.chave}`} rows={3} maxLength={4000} value={valores[c.chave] ?? ''} onChange={e => setValores({ ...valores, [c.chave]: e.target.value })} />
            : <Input id={`campo-${c.chave}`} type={c.tipo === 'data' ? 'date' : c.tipo === 'numero' ? 'number' : 'text'} maxLength={500} value={valores[c.chave] ?? ''} onChange={e => setValores({ ...valores, [c.chave]: e.target.value })} />}
        </div>)}
        <div className="space-y-1.5"><Label htmlFor="campo-data-documento" className="text-xs">Data do documento</Label><Input id="campo-data-documento" type="date" required value={data} onChange={e => setData(e.target.value)} /></div>
        <Button type="submit" disabled={busy}><Download className="h-4 w-4" />{busy ? 'Gerando…' : 'Gerar PDF'}</Button>
      </form>
      <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start"><MinutaFisicaPreview minuta={minuta} /></aside>
    </div>
  </section>;
}

function ModelStudio({ inicial, onClose, onSaved }: { inicial: Rascunho; onClose: () => void; onSaved: () => void }) {
  const [m, setM] = useState<Rascunho>(inicial);
  const [busy, setBusy] = useState(false);
  const texto = useRef<Editor | null>(null);
  const salvar = useServerFn(salvarModeloMinuta);
  const config = (parte: Partial<Rascunho['configuracao']>) => setM(atual => ({ ...atual, configuracao: { ...atual.configuracao, ...parte } }));

  const editorReady = useCallback((editor: Editor | null) => { texto.current = editor; }, []);
  function inserirTag(chave: string) {
    texto.current?.chain().focus(undefined, { scrollIntoView: false }).insertContent(`{{${chave}}}`).run();
  }
  function renomearCampo(indice: number, rotulo: string) {
    setM(atual => {
      const campo = atual.campos[indice]; if (!campo) return atual;
      const nova = chaveCampo(rotulo, atual.campos.filter((_, i) => i !== indice).map(c => c.chave), indice);
      const troca = (t: string) => renomearTag(t, campo.chave, nova);
      return { ...atual, texto: troca(atual.texto), campos: atual.campos.map((c, i) => i === indice ? { ...c, rotulo, chave: nova } : c),
        configuracao: { ...atual.configuracao, textoFormatado: atual.configuracao.textoFormatado ? JSON.parse(troca(JSON.stringify(atual.configuracao.textoFormatado))) : undefined, assinaturas: atual.configuracao.assinaturas.map(a => ({ nome: troca(a.nome), funcao: troca(a.funcao) })) } };
    });
  }
  async function persistir() {
    if (m.campos.some(c => !c.rotulo.trim())) { toast.error('Dê um nome a cada campo do formulário.'); return; }
    setBusy(true);
    try { await salvar({ data: { ...(m.id ? { id: m.id } : {}), numero: m.numero, titulo: m.titulo, campos: m.campos, texto: m.texto, configuracao: m.configuracao } }); toast.success('Modelo salvo e disponível para todos.'); onSaved(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o modelo.'); }
    finally { setBusy(false); }
  }
  const exemplo = Object.fromEntries(m.campos.map(c => [c.chave, c.tipo === 'data' ? '' : `[${c.rotulo}]`]));

  return <section>
    <Button variant="ghost" size="sm" className="mb-3" onClick={onClose}><ArrowLeft className="h-4 w-4" />Voltar aos modelos</Button>
    <div className="grid gap-6 lg:grid-cols-2">
      <form className="space-y-5 rounded-lg border bg-card p-4 text-card-foreground" onSubmit={e => { e.preventDefault(); void persistir(); }}>
        <fieldset className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
          <legend className="px-1 text-sm font-semibold">Identificação do modelo</legend>
          <div className="space-y-1.5"><Label htmlFor="modelo-numero" className="text-xs">Número</Label><Input id="modelo-numero" type="number" min={1} max={999} required value={m.numero} onChange={e => setM({ ...m, numero: Math.min(999, Math.max(1, Math.trunc(Number(e.target.value) || 1))) })} /></div>
          <div className="min-w-0 space-y-1.5"><Label htmlFor="modelo-titulo" className="text-xs">Título (aparece no documento)</Label><Input id="modelo-titulo" required minLength={2} maxLength={200} value={m.titulo} onChange={e => setM({ ...m, titulo: e.target.value })} /></div>
          <p className="col-span-2 text-xs text-muted-foreground">O número {codigoModelo(m.numero)} aparece só neste painel; o documento final leva apenas o título.</p>
        </fieldset>
        <fieldset className="space-y-2 border-t pt-4">
          <legend className="px-1 text-sm font-semibold">Campos do formulário</legend>
          {m.campos.map((c, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
            <div className="min-w-0 space-y-1"><Label htmlFor={`campo-rotulo-${i}`} className="text-xs">Nome do campo</Label><Input id={`campo-rotulo-${i}`} maxLength={100} value={c.rotulo} onChange={e => renomearCampo(i, e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor={`campo-tipo-${i}`} className="text-xs">Tipo</Label><select id={`campo-tipo-${i}`} className={selectClass} value={c.tipo} onChange={e => setM({ ...m, campos: m.campos.map((x, j) => j === i ? { ...x, tipo: e.target.value as TipoCampoModelo } : x) })}>{TIPOS_CAMPO_MODELO.map(t => <option key={t} value={t}>{ROTULOS_TIPO_CAMPO[t]}</option>)}</select></div>
            <Button type="button" size="icon" variant="outline" aria-label={`Remover campo ${i + 1}`} onClick={() => setM({ ...m, campos: m.campos.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
          </div>)}
          <Button type="button" size="sm" variant="outline" disabled={m.campos.length >= 40} onClick={() => setM({ ...m, campos: [...m.campos, { chave: chaveCampo('', m.campos.map(c => c.chave), m.campos.length), rotulo: '', tipo: 'texto' }] })}><Plus className="h-4 w-4" />Adicionar campo</Button>
        </fieldset>
        <fieldset className="space-y-2 border-t pt-4">
          <legend className="px-1 text-sm font-semibold">Texto do documento</legend>
          <p className="text-xs text-muted-foreground">Toque em um campo para colocar a resposta nesse ponto do texto.</p>
          <div className="flex flex-wrap gap-1.5">{m.campos.filter(c => c.rotulo.trim()).map(c => <Button key={c.chave} type="button" size="sm" variant="secondary" className="h-7 text-xs" onClick={() => inserirTag(c.chave)}>+ {c.rotulo}</Button>)}</div>
          <RichTextEditor text={m.texto} content={m.configuracao.textoFormatado} onReady={editorReady} onChange={(text, content) => setM(atual => ({ ...atual, texto: text, configuracao: { ...atual.configuracao, textoFormatado: content } }))} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="modelo-espacamento" className="text-xs">Espaçamento entre linhas</Label><select id="modelo-espacamento" className={selectClass} value={m.configuracao.espacamento} onChange={e => { const value = Number(e.target.value); config({ espacamento: value }); texto.current?.chain().selectAll().updateAttributes('paragraph', { lineSpacing: value * 1.1 }).run(); }}>{ESPACAMENTOS_MODELO.map(v => <option key={v} value={v}>{v.toLocaleString('pt-BR')}</option>)}</select></div>
            <div className="space-y-1"><Label htmlFor="modelo-alinhamento" className="text-xs">Alinhamento do texto</Label><select id="modelo-alinhamento" className={selectClass} value={m.configuracao.alinhamento} onChange={e => { const value = e.target.value === 'left' ? 'left' : 'justify'; config({ alinhamento: value }); texto.current?.chain().selectAll().setTextAlign(value).run(); }}><option value="justify">Justificado</option><option value="left">À esquerda</option></select></div>
          </div>
        </fieldset>
        <fieldset className="grid gap-3 border-t pt-4 sm:grid-cols-2">
          <legend className="px-1 text-sm font-semibold">Formatação da data</legend>
          <div><Label htmlFor="data-formato">Formato</Label><select id="data-formato" className={selectClass} value={m.configuracao.dataFormato ?? 'extenso'} onChange={e => config({ dataFormato: e.target.value === 'numerica' ? 'numerica' : 'extenso' })}><option value="extenso">Por extenso</option><option value="numerica">Dia/mês/ano</option></select></div>
          <div><Label htmlFor="data-alinhamento">Alinhamento da data</Label><select id="data-alinhamento" className={selectClass} value={m.configuracao.dataAlinhamento ?? 'right'} onChange={e => config({ dataAlinhamento: e.target.value as 'left' | 'center' | 'right' })}><option value="left">À esquerda</option><option value="center">Centro</option><option value="right">À direita</option></select></div>
          <div><Label htmlFor="data-posicao">Posição da data</Label><select id="data-posicao" className={selectClass} value={m.configuracao.dataPosicao ?? 'inicio'} onChange={e => config({ dataPosicao: e.target.value === 'final' ? 'final' : 'inicio' })}><option value="inicio">Antes do título</option><option value="final">Após o texto</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={m.configuracao.dataNegrito ?? false} onChange={e => config({ dataNegrito: e.target.checked })} />Data em negrito</label>
        </fieldset>
        <fieldset className="space-y-2 border-t pt-4">
          <legend className="px-1 text-sm font-semibold">Linhas de assinatura</legend>
          <p className="text-xs text-muted-foreground">Escreva o nome ou use um campo, por exemplo {'{{nome}}'}.</p>
          {m.configuracao.assinaturas.map((a, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
            <div className="min-w-0 space-y-1"><Label htmlFor={`assinatura-nome-${i}`} className="text-xs">Nome</Label><Input id={`assinatura-nome-${i}`} maxLength={200} value={a.nome} onChange={e => config({ assinaturas: m.configuracao.assinaturas.map((x, j) => j === i ? { ...x, nome: e.target.value } : x) })} /></div>
            <div className="min-w-0 space-y-1"><Label htmlFor={`assinatura-funcao-${i}`} className="text-xs">Função</Label><Input id={`assinatura-funcao-${i}`} maxLength={200} value={a.funcao} onChange={e => config({ assinaturas: m.configuracao.assinaturas.map((x, j) => j === i ? { ...x, funcao: e.target.value } : x) })} /></div>
            <Button type="button" size="icon" variant="outline" aria-label={`Remover assinatura ${i + 1}`} onClick={() => config({ assinaturas: m.configuracao.assinaturas.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
          </div>)}
          <Button type="button" size="sm" variant="outline" disabled={m.configuracao.assinaturas.length >= 8} onClick={() => config({ assinaturas: [...m.configuracao.assinaturas, { nome: '', funcao: '' }] })}><Plus className="h-4 w-4" />Adicionar assinatura</Button>
        </fieldset>
        <div className="flex justify-end border-t pt-4"><Button type="submit" disabled={busy}><Save className="h-4 w-4" />{busy ? 'Salvando…' : 'Salvar modelo'}</Button></div>
      </form>
      <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start"><p className="mb-2 text-xs font-medium uppercase tracking-wider text-foreground">Prévia do documento</p><MinutaFisicaPreview minuta={preencherModelo(m, exemplo, hojeISO())} /></aside>
    </div>
  </section>;
}
