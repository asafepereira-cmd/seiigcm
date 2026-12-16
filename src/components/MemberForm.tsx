import { useEffect, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { salvarIntegrante } from '@/lib/integrantes.functions';
import { listarUnidades } from '@/lib/unidades.functions';
import { ordenarUnidadesHierarquia, type Unidade } from '@/lib/unidades';
import { hojeISO } from '@/lib/documento';

export type CadastroPessoa = {
  id: string; nome: string; cpf: string; rg: string; data_nascimento: string | null; telefone: string; email: string;
  endereco: string; vinculo: string; funcao: string; unidade: string; unidade_id: string | null; data_ingresso: string;
  situacao: string; observacoes: string; dados_extras: unknown;
};
type Situacao = 'Ativo' | 'Afastado' | 'Desligado';
type Extra = { rotulo: string; valor: string };
const VINCULOS = ['Integrante', 'Colaborador', 'Parceiro', 'Voluntário', 'Prestador de serviço', 'Empresa credenciada'];

function extrasDe(valor: unknown): Extra[] {
  return Array.isArray(valor) ? valor.flatMap(e => e && typeof e.rotulo === 'string' ? [{ rotulo: e.rotulo as string, valor: typeof e.valor === 'string' ? e.valor as string : '' }] : []) : [];
}

function estadoInicial(c?: CadastroPessoa) {
  return {
    nome: c?.nome ?? '', cpf: c?.cpf ?? '', rg: c?.rg ?? '', dataNascimento: c?.data_nascimento ?? '', telefone: c?.telefone ?? '',
    email: c?.email ?? '', endereco: c?.endereco ?? '', vinculo: c?.vinculo ?? 'Integrante', funcao: c?.funcao ?? '',
    unidade: c?.unidade ?? '', unidadeId: c?.unidade_id ?? null as string | null, dataIngresso: c?.data_ingresso ?? hojeISO(),
    situacao: (c?.situacao === 'Afastado' || c?.situacao === 'Desligado' ? c.situacao : 'Ativo') as Situacao,
    observacoes: c?.observacoes ?? '', extras: extrasDe(c?.dados_extras),
  };
}

/** Registration form for people and members; drafts are produced in the separate models module. */
export function MemberForm({ inicial, onSaved }: { inicial?: CadastroPessoa; onSaved?: (id: string) => void }) {
  const [d, setD] = useState(() => estadoInicial(inicial));
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [busy, setBusy] = useState(false);
  const salvar = useServerFn(salvarIntegrante);
  const carregarUnidades = useServerFn(listarUnidades);
  useEffect(() => { void carregarUnidades().then(setUnidades).catch(() => {}); }, []);
  const opcoesUnidade = ordenarUnidadesHierarquia(unidades);
  const set = <K extends keyof typeof d>(campo: K, valor: (typeof d)[K]) => setD(atual => ({ ...atual, [campo]: valor }));

  async function persistir() {
    setBusy(true);
    try {
      const salvo = await salvar({ data: {
        ...(inicial ? { id: inicial.id } : {}), nome: d.nome, cpf: d.cpf, rg: d.rg, data_nascimento: d.dataNascimento || null,
        telefone: d.telefone, email: d.email, endereco: d.endereco, vinculo: d.vinculo, funcao: d.funcao, unidade: d.unidade,
        unidade_id: d.unidadeId, data_ingresso: d.dataIngresso, situacao: d.situacao, observacoes: d.observacoes,
        dados_extras: d.extras.filter(e => e.rotulo.trim() || e.valor.trim()),
      } });
      toast.success(inicial ? 'Cadastro atualizado.' : 'Cadastro salvo.');
      onSaved?.(salvo.id);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }

  return <form className="space-y-5" onSubmit={event => { event.preventDefault(); void persistir(); }}>
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-semibold">Identificação</legend>
      <Field id="member-name" label="Nome completo / Razão social" className="sm:col-span-2"><Input id="member-name" required minLength={3} maxLength={200} value={d.nome} onChange={e => set('nome', e.target.value)} /></Field>
      <Field id="member-document" label="CPF / CNPJ"><Input id="member-document" maxLength={30} value={d.cpf} onChange={e => set('cpf', e.target.value)} /></Field>
      <Field id="member-rg" label="RG (opcional)"><Input id="member-rg" maxLength={30} value={d.rg} onChange={e => set('rg', e.target.value)} /></Field>
      <Field id="member-birth" label="Data de nascimento"><Input id="member-birth" type="date" value={d.dataNascimento} onChange={e => set('dataNascimento', e.target.value)} /></Field>
      <Field id="member-entry" label="Data de ingresso"><Input id="member-entry" type="date" required value={d.dataIngresso} onChange={e => set('dataIngresso', e.target.value)} /></Field>
      <Field id="member-phone" label="Telefone"><Input id="member-phone" maxLength={40} value={d.telefone} onChange={e => set('telefone', e.target.value)} /></Field>
      <Field id="member-email" label="E-mail"><Input id="member-email" type="email" maxLength={200} value={d.email} onChange={e => set('email', e.target.value)} /></Field>
      <Field id="member-address" label="Endereço" className="sm:col-span-2"><Input id="member-address" maxLength={500} value={d.endereco} onChange={e => set('endereco', e.target.value)} /></Field>
    </fieldset>
    <fieldset className="grid gap-3 border-t pt-4 sm:grid-cols-2">
      <legend className="px-1 text-sm font-semibold">Vínculo</legend>
      <Field id="member-bond" label="Tipo de vínculo"><Input id="member-bond" required minLength={2} maxLength={100} list="member-bond-options" value={d.vinculo} onChange={e => set('vinculo', e.target.value)} /><datalist id="member-bond-options">{VINCULOS.map(v => <option key={v} value={v} />)}</datalist></Field>
      <Field id="member-role" label="Função / Atividade"><Input id="member-role" maxLength={200} value={d.funcao} onChange={e => set('funcao', e.target.value)} /></Field>
      {opcoesUnidade.length > 0 && <Field id="member-unit-official" label="Unidade oficial">
        <select id="member-unit-official" className="h-9 w-full rounded-md border bg-card px-2 text-sm" value={d.unidadeId ?? ''} onChange={e => {
          const id = e.target.value || null;
          const escolhida = unidades.find(u => u.id === id);
          setD(atual => ({ ...atual, unidadeId: id, unidade: escolhida ? escolhida.nome : atual.unidade }));
        }}>
          <option value="">Sem vínculo oficial</option>
          {opcoesUnidade.map(item => <option key={item.unidade.id} value={item.unidade.id}>{item.unidade.nome} ({item.siglaCompleta})</option>)}
        </select>
      </Field>}
      <Field id="member-unit" label="Unidade / Setor"><Input id="member-unit" required minLength={2} maxLength={200} value={d.unidade} onChange={e => set('unidade', e.target.value)} /></Field>
      <Field id="member-status" label="Situação"><select id="member-status" className="h-9 w-full rounded-md border bg-card px-2 text-sm" value={d.situacao} onChange={e => set('situacao', e.target.value as Situacao)}><option>Ativo</option><option>Afastado</option><option>Desligado</option></select></Field>
    </fieldset>
    <fieldset className="space-y-3 border-t pt-4">
      <legend className="px-1 text-sm font-semibold">Outras informações</legend>
      {d.extras.map((campo, indice) => <div key={indice} className="flex items-end gap-2">
        <Field id={`extra-label-${indice}`} label="Campo"><Input id={`extra-label-${indice}`} maxLength={100} value={campo.rotulo} onChange={e => set('extras', d.extras.map((c, i) => i === indice ? { ...c, rotulo: e.target.value } : c))} /></Field>
        <Field id={`extra-value-${indice}`} label="Conteúdo"><Input id={`extra-value-${indice}`} maxLength={2000} value={campo.valor} onChange={e => set('extras', d.extras.map((c, i) => i === indice ? { ...c, valor: e.target.value } : c))} /></Field>
        <Button type="button" size="icon" variant="outline" aria-label={`Remover campo ${indice + 1}`} onClick={() => set('extras', d.extras.filter((_, i) => i !== indice))}><Trash2 className="h-4 w-4" /></Button>
      </div>)}
      <Button type="button" variant="outline" size="sm" disabled={d.extras.length >= 30} onClick={() => set('extras', [...d.extras, { rotulo: '', valor: '' }])}><Plus className="h-4 w-4" />Adicionar campo</Button>
      <Field id="member-notes" label="Observações internas"><Textarea id="member-notes" rows={3} maxLength={10000} value={d.observacoes} onChange={e => set('observacoes', e.target.value)} /></Field>
    </fieldset>
    <div className="flex justify-end border-t pt-4"><Button type="submit" disabled={busy}><Save className="h-4 w-4" />{busy ? 'Aguarde…' : inicial ? 'Salvar alterações' : 'Salvar cadastro'}</Button></div>
  </form>;
}

function Field({ id, label, className, children }: { id: string; label: string; className?: string; children: ReactNode }) {
  return <div className={`min-w-0 flex-1 space-y-1.5 ${className ?? ''}`}><Label htmlFor={id} className="text-xs">{label}</Label>{children}</div>;
}
