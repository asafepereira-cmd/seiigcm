import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { toast } from 'sonner';
import { AppHeader, AppFooter } from '@/components/AppHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  listarContasUnidade,
  criarContaUnidade,
  atualizarContaUnidade,
  alterarSenhaContaUnidade,
} from '@/lib/contas-unidade.functions';
import { ordenarUnidadesHierarquia, siglaUnidade, type TramitacaoEscopo } from '@/lib/unidades';

const options = queryOptions({ queryKey: ['contas-unidade'], queryFn: () => listarContasUnidade() });

export const Route = createFileRoute('/_authenticated/contas-unidade')({
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  head: () => ({ meta: [
    { title: 'Contas da unidade — SEII GCM' },
    { name: 'description', content: 'Gestão de usuários e permissões vinculadas à unidade no SEII GCM.' },
    { property: 'og:title', content: 'Contas da unidade — SEII GCM' },
    { property: 'og:description', content: 'Gestão de membros e permissões da unidade.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: ContasUnidade,
});

type ContaUnidade = Awaited<ReturnType<typeof listarContasUnidade>>['contas'][number];

function ContasUnidade() {
  const { data, refetch } = useSuspenseQuery(options);
  const criar = useServerFn(criarContaUnidade);
  const atualizar = useServerFn(atualizarContaUnidade);
  const mudarSenha = useServerFn(alterarSenhaContaUnidade);
  const opcoesUnidade = ordenarUnidadesHierarquia(data.subunidades);

  const [tipoPainel, setTipoPainel] = useState<'individual' | 'setor'>('individual');
  const [nome, setNome] = useState('');
  const [funcao, setFuncao] = useState('');
  const [setor, setSetor] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [unidadeId, setUnidadeId] = useState(data.unidade.id);
  const [tramitacao, setTramitacao] = useState<TramitacaoEscopo>(data.tramitacaoEscopo);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);

  const [editando, setEditando] = useState<ContaUnidade | null>(null);
  const [senhaId, setSenhaId] = useState<string | null>(null);
  const [novaSenha, setNovaSenha] = useState('');
  const [perms, setPerms] = useState({
    tipo_painel: 'individual' as 'individual' | 'setor',
    setor: '',
    responsavel: '',
    nome: '',
    funcao: '',
    pode_emitir: true,
    pode_assinar: true,
    pode_comentar: true,
    ativo: true,
    unidade_id: data.unidade.id,
    tramitacao_escopo: data.tramitacaoEscopo as TramitacaoEscopo,
  });

  function abrirEdicao(conta: ContaUnidade) {
    setEditando(conta);
    setPerms({
      tipo_painel: conta.painel.tipo_painel === 'setor' ? 'setor' : 'individual',
      setor: conta.painel.setor,
      responsavel: conta.painel.responsavel,
      nome: conta.painel.nome,
      funcao: conta.painel.funcao,
      pode_emitir: conta.painel.pode_emitir,
      pode_assinar: conta.painel.pode_assinar,
      pode_comentar: conta.painel.pode_comentar,
      ativo: conta.painel.ativo,
      unidade_id: conta.painel.unidade_id ?? data.unidade.id,
      tramitacao_escopo: conta.painel.tramitacao_escopo === 'unidade' ? 'unidade' : 'todos',
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Contas da unidade</h1>
          <p className="mt-1 text-sm text-foreground/80">
            {data.unidade.sigla} — {data.unidade.nome} ({data.unidade.siglaCompleta}) · {data.contas.length} conta(s)
          </p>
        </div>

        {data.podeCriar && (
          <section className="space-y-4 rounded-lg bg-card p-4 text-card-foreground">
            <h2 className="text-lg font-bold">Novo usuário na unidade</h2>
            <form
              className="grid gap-3 sm:grid-cols-2"
              onSubmit={async e => {
                e.preventDefault();
                setBusy(true);
                try {
                  await criar({
                    data: {
                      email,
                      password: senha,
                      tipo_painel: tipoPainel,
                      nome,
                      funcao,
                      setor,
                      responsavel,
                      unidade_id: unidadeId,
                      tramitacao_escopo: data.tramitacaoEscopo === 'unidade' ? 'unidade' : tramitacao,
                    },
                  });
                  setNome(''); setFuncao(''); setSetor(''); setResponsavel(''); setEmail(''); setSenha('');
                  toast.success('Usuário criado na unidade.');
                  void refetch();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Erro ao criar conta.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div>
                <Label htmlFor="cu-tipo">Configuração do painel</Label>
                <select id="cu-tipo" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm" value={tipoPainel} onChange={e => setTipoPainel(e.target.value === 'setor' ? 'setor' : 'individual')}>
                  <option value="individual">Emissão única — pessoa</option>
                  <option value="setor">Órgão / setor</option>
                </select>
              </div>
              <div>
                <Label htmlFor="cu-unidade">Lotação na unidade</Label>
                <select id="cu-unidade" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm" value={unidadeId} onChange={e => setUnidadeId(e.target.value)}>
                  {opcoesUnidade.map(item => <option key={item.unidade.id} value={item.unidade.id}>{item.unidade.nome} ({item.unidade.sigla})</option>)}
                </select>
              </div>
              {tipoPainel === 'setor' ? (
                <>
                  <div><Label htmlFor="cu-setor">Nome do setor</Label><Input id="cu-setor" required value={setor} onChange={e => setSetor(e.target.value)} /></div>
                  <div><Label htmlFor="cu-resp">Responsável (opcional)</Label><Input id="cu-resp" value={responsavel} onChange={e => setResponsavel(e.target.value)} /></div>
                </>
              ) : (
                <>
                  <div><Label htmlFor="cu-nome">Nome completo</Label><Input id="cu-nome" required maxLength={200} value={nome} onChange={e => setNome(e.target.value)} /></div>
                  <div><Label htmlFor="cu-funcao">Função</Label><Input id="cu-funcao" required maxLength={200} value={funcao} onChange={e => setFuncao(e.target.value)} /></div>
                </>
              )}
              <div className="sm:col-span-2">
                <Label htmlFor="cu-tram">Regra de tramitação</Label>
                <select id="cu-tram" disabled={data.tramitacaoEscopo === 'unidade'} className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm disabled:opacity-60" value={data.tramitacaoEscopo === 'unidade' ? 'unidade' : tramitacao} onChange={e => setTramitacao(e.target.value === 'unidade' ? 'unidade' : 'todos')}>
                  <option value="unidade">Somente entre a unidade principal vinculada</option>
                  <option value="todos">Pode enviar para outros setores</option>
                </select>
              </div>
              <div><Label htmlFor="cu-email">E-mail</Label><Input id="cu-email" type="text" inputMode="email" required value={email} onChange={e => setEmail(e.target.value)} /></div>
              <div><Label htmlFor="cu-senha">Senha inicial (mín. 8)</Label><Input id="cu-senha" type="password" minLength={8} required value={senha} onChange={e => setSenha(e.target.value)} /></div>
              <div className="sm:col-span-2"><Button disabled={busy} type="submit">{busy ? 'Aguarde...' : 'Cadastrar na unidade'}</Button></div>
            </form>
          </section>
        )}

        <ul className="space-y-3">
          {data.contas.map(c => (
            <li key={c.id} className="rounded-lg bg-card p-4 text-card-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <div className="mr-auto min-w-0">
                  <p className="truncate font-bold">{c.painel.nome || c.email}{c.propria ? ' (você)' : ''}</p>
                  <p className="truncate text-sm text-muted-foreground">{c.email} · {c.painel.funcao}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.painel.ativo ? 'Ativa' : 'Desativada'} · {c.painel.pode_emitir ? 'Emite' : 'Não emite'} · {c.painel.pode_assinar ? 'Assina' : 'Não assina'} · {c.painel.unidade_id ? siglaUnidade(c.painel.unidade_id, data.subunidades) : data.unidade.sigla} · {c.painel.tramitacao_escopo === 'unidade' ? 'Tramita só na unidade' : 'Tramita entre setores'}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => abrirEdicao(c)}>Editar</Button>
                {!c.propria && <Button size="sm" variant="outline" onClick={() => { setSenhaId(c.id); setNovaSenha(''); }}>Alterar senha</Button>}
              </div>
            </li>
          ))}
        </ul>
      </main>
      <AppFooter />

      <Dialog open={!!senhaId} onOpenChange={o => !o && setSenhaId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Alterar senha</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="cu-nova-senha">Nova senha (mín. 8)</Label><Input id="cu-nova-senha" type="password" minLength={8} value={novaSenha} onChange={e => setNovaSenha(e.target.value)} /></div>
            <Button disabled={busy || novaSenha.length < 8} className="w-full" onClick={async () => { if (!senhaId) return; setBusy(true); try { await mudarSenha({ data: { id: senhaId, password: novaSenha } }); toast.success('Senha alterada.'); setSenhaId(null); } catch (e) { toast.error(e instanceof Error ? e.message : 'Erro.'); } finally { setBusy(false); } }}>Salvar</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editando} onOpenChange={o => !o && setEditando(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar conta — {editando?.painel.nome || editando?.email}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="edit-cu-un">Lotação na unidade</Label>
              <select id="edit-cu-un" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm" value={perms.unidade_id} onChange={e => setPerms({ ...perms, unidade_id: e.target.value })}>
                {opcoesUnidade.map(item => <option key={item.unidade.id} value={item.unidade.id}>{item.unidade.nome} ({item.unidade.sigla})</option>)}
              </select>
            </div>
            <div><Label htmlFor="edit-cu-nome">Nome completo</Label><Input id="edit-cu-nome" value={perms.nome} onChange={e => setPerms({ ...perms, nome: e.target.value })} /></div>
            <div><Label htmlFor="edit-cu-funcao">Função</Label><Input id="edit-cu-funcao" value={perms.funcao} onChange={e => setPerms({ ...perms, funcao: e.target.value })} /></div>
            <div>
              <Label htmlFor="edit-cu-tram">Regra de tramitação</Label>
              <select id="edit-cu-tram" disabled={data.tramitacaoEscopo === 'unidade'} className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm disabled:opacity-60" value={data.tramitacaoEscopo === 'unidade' ? 'unidade' : perms.tramitacao_escopo} onChange={e => setPerms({ ...perms, tramitacao_escopo: e.target.value === 'unidade' ? 'unidade' : 'todos' })}>
                <option value="unidade">Somente entre a unidade principal vinculada</option>
                <option value="todos">Pode enviar para outros setores</option>
              </select>
            </div>
            {([['pode_emitir', 'Pode emitir docs'], ['pode_assinar', 'Pode enviar solicitações de assinatura'], ['pode_comentar', 'Pode comentar nos docs'], ['ativo', 'Conta ativa']] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <Checkbox checked={perms[k]} onCheckedChange={v => setPerms({ ...perms, [k]: v === true })} /> {l}
              </label>
            ))}
            <Button disabled={busy} className="w-full" onClick={async () => { if (!editando) return; setBusy(true); try { await atualizar({ data: { id: editando.id, ...perms } }); toast.success('Conta atualizada.'); setEditando(null); void refetch(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Erro.'); } finally { setBusy(false); } }}>Salvar alterações</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}