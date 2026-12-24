import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { toast } from 'sonner';
import { AppHeader, AppFooter } from '@/components/AppHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MotivoDialog, type PedidoMotivo } from '@/components/MotivoDialog';
import { NovaContaForm } from '@/components/NovaContaForm';
import { atribuirAcessoHub } from '@/lib/hubstudio.functions';
import { ATRIBUICOES_HUBSTUDIO, type AtribuicaoHubstudio } from '@/lib/hubstudio';
import { listarContas, alterarEmail, alterarSenha, excluirConta, atualizarPermissoes } from '@/lib/contas.functions';
import { listarUnidades } from '@/lib/unidades.functions';
import { ordenarUnidadesHierarquia, siglaUnidade, type TramitacaoEscopo } from '@/lib/unidades';

const options = queryOptions({ queryKey: ['contas'], queryFn: () => listarContas() });
const unidadesOptions = queryOptions({ queryKey: ['unidades'], queryFn: () => listarUnidades() });

export const Route = createFileRoute('/_authenticated/contas')({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(options),
      context.queryClient.ensureQueryData(unidadesOptions),
    ]);
  },
  head: () => ({ meta: [
    { title: 'Painel de contas — SEII GCM' },
    { name: 'description', content: 'Gestão das contas de acesso ao SEII GCM.' },
    { property: 'og:title', content: 'Painel de contas — SEII GCM' },
    { property: 'og:description', content: 'Gestão das contas de acesso.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: Contas,
});

type Conta = Awaited<ReturnType<typeof listarContas>>[number];

const ROTULO: Record<string, string> = { admin: 'Administrador', pedagogica: 'Gestora Pedagógica', administrativa: 'Gestora Administrativa', emissor: 'Painel de emissão' };

function Contas() {
  const { data: contas, refetch } = useSuspenseQuery(options);
  const queryClient = useQueryClient();
  const { data: unidades } = useSuspenseQuery(unidadesOptions);
  const opcoesUnidade = ordenarUnidadesHierarquia(unidades);
  const mudarEmail = useServerFn(alterarEmail);
  const mudarSenha = useServerFn(alterarSenha);
  const excluir = useServerFn(excluirConta);
  const salvarPerms = useServerFn(atualizarPermissoes);
  const [editando, setEditando] = useState<Conta | null>(null);
  const [senhaId, setSenhaId] = useState<string | null>(null);
  const [emailId, setEmailId] = useState<string | null>(null);
  const [valor, setValor] = useState('');
  const [perms, setPerms] = useState({ tipo_painel: 'individual' as 'individual'|'setor', setor: '', responsavel: '', nome: '', funcao: '', pode_emitir: false, pode_assinar: false, pode_comentar: false, ativo: true, unidade_id: null as string | null, admin_unidade: false, pode_criar_usuarios_unidade: false, tramitacao_escopo: 'todos' as TramitacaoEscopo, atribuicao_assinatura: '' });
  const [busy, setBusy] = useState(false);
  const [exclusao, setExclusao] = useState<PedidoMotivo | null>(null);
  const atribuirHub = useServerFn(atribuirAcessoHub);
  const [hubConta, setHubConta] = useState<Conta | null>(null);
  const [hubAtribuicao, setHubAtribuicao] = useState<AtribuicaoHubstudio>('solicitacoes');

  function abrirPerms(c: Conta) {
    setEditando(c);
    setPerms({ tipo_painel: c.painel?.tipo_painel === 'setor' ? 'setor' : 'individual', setor: c.painel?.setor ?? '', responsavel: c.painel?.responsavel ?? '', nome: c.painel?.nome ?? '', funcao: c.painel?.funcao ?? '', pode_emitir: c.painel?.pode_emitir ?? false, pode_assinar: c.painel?.pode_assinar ?? false, pode_comentar: c.painel?.pode_comentar ?? false, ativo: c.painel?.ativo ?? true, unidade_id: c.painel?.unidade_id ?? null, admin_unidade: c.painel?.admin_unidade ?? false, pode_criar_usuarios_unidade: c.painel?.pode_criar_usuarios_unidade ?? false, tramitacao_escopo: c.painel?.tramitacao_escopo === 'unidade' ? 'unidade' : 'todos', atribuicao_assinatura: c.painel?.atribuicao_assinatura ?? '' });
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8">
        <h1 className="text-2xl font-bold text-foreground">Painel de contas</h1>
        <Button asChild><Link to="/contas-hub">Contas HUBSTUDIO</Link></Button>
        <p className="text-foreground/80">{contas.length} conta(s) com acesso ao sistema.</p>
        <NovaContaForm onCreated={() => void refetch()} unidades={unidades} />
        <ul className="space-y-3">
          {contas.map(c => (
            <li key={c.id} className="space-y-3 rounded-lg bg-card p-4 text-card-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <div className="mr-auto min-w-0">
                  <p className="truncate font-bold">{c.painel?.nome ?? c.email}</p>
                  <p className="truncate text-sm text-muted-foreground">{c.email} · {ROTULO[c.role] ?? c.role}{c.painel ? ` · ${c.painel.funcao}` : ''}{c.hub ? ' · Acesso ao HUB' : ''}</p>
                  {c.painel && <p className="text-xs text-muted-foreground">{c.painel.ativo ? 'Ativa' : 'Desativada'} · {c.painel.pode_emitir ? 'Emite' : 'Não emite'} · {c.painel.pode_assinar ? 'Assina' : 'Não assina'} · {c.painel.pode_comentar ? 'Comenta' : 'Não comenta'}{c.painel.unidade_id ? ` · ${siglaUnidade(c.painel.unidade_id, unidades)}` : ''}{c.painel.admin_unidade ? ' · Gestor da unidade' : ''}{c.painel.pode_criar_usuarios_unidade ? ' · Cria usuários' : ''} · {c.painel.tramitacao_escopo === 'unidade' ? 'Tramita só na unidade' : 'Tramita entre setores'}</p>}
                </div>
                <Button size="sm" variant="outline" onClick={() => abrirPerms(c)}>Alterar nome</Button>
                <Button size="sm" variant="outline" onClick={() => { setEmailId(c.id); setValor(c.email); }}>Alterar e-mail</Button>
                <Button size="sm" variant="outline" onClick={() => { setSenhaId(c.id); setValor(''); }}>Alterar senha</Button>
                <Button size="sm" variant="outline" onClick={() => abrirPerms(c)}>Editar permissão</Button>
                <Button size="sm" variant="outline" disabled={c.hub} onClick={() => { setHubConta(c); setHubAtribuicao('solicitacoes'); }}>{c.hub ? 'Acesso ao HUB atribuído' : 'Atribuir acesso ao HUB'}</Button>
                <Button size="sm" variant="destructive" onClick={() => setExclusao({ titulo: `Excluir a conta ${c.email}`, confirmar: async motivo => { await excluir({ data: { id: c.id, motivo } }); toast.success('Conta excluída'); void refetch(); } })}>Excluir</Button>
              </div>
            </li>
          ))}
        </ul>
      </main>
      <AppFooter />
      <MotivoDialog pedido={exclusao} onClose={() => setExclusao(null)} />

      <Dialog open={!!hubConta} onOpenChange={o => !o && setHubConta(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Atribuir acesso ao HUB</DialogTitle><DialogDescription>{hubConta?.painel?.nome ?? hubConta?.email} entra no Hub Studio com o mesmo e-mail e a mesma senha do SEII.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="hub-atribuicao">Atribuição no HUB</Label>
              <select id="hub-atribuicao" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm text-card-foreground" value={hubAtribuicao} onChange={e => setHubAtribuicao(e.target.value === 'solicitacoes_noticias' ? 'solicitacoes_noticias' : 'solicitacoes')}>
                <option value="solicitacoes">{ATRIBUICOES_HUBSTUDIO.solicitacoes}</option>
                <option value="solicitacoes_noticias">{ATRIBUICOES_HUBSTUDIO.solicitacoes_noticias}</option>
              </select>
            </div>
            <Button disabled={busy} className="w-full" onClick={async () => { if (!hubConta) return; setBusy(true); try { await atribuirHub({ data: { id: hubConta.id, atribuicao: hubAtribuicao } }); toast.success('Acesso ao HUB atribuído'); setHubConta(null); await queryClient.invalidateQueries({ queryKey: ['contas-hubstudio'] }); void refetch(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Erro.'); } finally { setBusy(false); } }}>Atribuir acesso</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!emailId} onOpenChange={o => !o && setEmailId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Alterar e-mail</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="novo-email">Novo e-mail</Label><Input id="novo-email" type="email" value={valor} onChange={e => setValor(e.target.value)} /></div>
            <Button disabled={busy} className="w-full" onClick={async () => { if (!emailId) return; setBusy(true); try { await mudarEmail({ data: { id: emailId, email: valor } }); toast.success('E-mail alterado'); setEmailId(null); refetch(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Erro.'); } finally { setBusy(false); } }}>Salvar</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!senhaId} onOpenChange={o => !o && setSenhaId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Alterar senha</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="nova-senha">Nova senha (mín. 8)</Label><Input id="nova-senha" type="password" minLength={8} value={valor} onChange={e => setValor(e.target.value)} /></div>
            <Button disabled={busy || valor.length < 8} className="w-full" onClick={async () => { if (!senhaId) return; setBusy(true); try { await mudarSenha({ data: { id: senhaId, password: valor } }); toast.success('Senha alterada. Entregue a nova senha ao titular.'); setSenhaId(null); } catch (e) { toast.error(e instanceof Error ? e.message : 'Erro.'); } finally { setBusy(false); } }}>Salvar</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editando} onOpenChange={o => !o && setEditando(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar permissão — {editando?.painel?.nome ?? editando?.email}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Tipo de painel</Label><select aria-label="Tipo de painel" className="h-9 w-full rounded-md border bg-card px-2" value={perms.tipo_painel} onChange={e=>setPerms({...perms,tipo_painel:e.target.value === "setor" ? "setor" : "individual"})}><option value="individual">Usuário</option><option value="setor">Órgão / setor</option></select></div>{perms.tipo_painel === "setor" && <><Label>Nome do setor</Label><Input aria-label="Nome do setor" value={perms.setor} onChange={e=>setPerms({...perms,setor:e.target.value,nome:e.target.value})}/><Label>Responsável (opcional)</Label><Input value={perms.responsavel} onChange={e=>setPerms({...perms,responsavel:e.target.value})}/></>}<div><Label htmlFor="perm-nome">Nome completo</Label><Input id="perm-nome" value={perms.nome} onChange={e => setPerms({ ...perms, nome: e.target.value })} /></div>
            <div><Label htmlFor="perm-funcao">Função</Label><Input id="perm-funcao" value={perms.funcao} onChange={e => setPerms({ ...perms, funcao: e.target.value })} /></div>
            <div>
              <Label htmlFor="perm-unidade">Unidade oficial</Label>
              <select id="perm-unidade" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm" value={perms.unidade_id ?? ''} onChange={e => { const next = e.target.value || null; setPerms({ ...perms, unidade_id: next, ...(next ? {} : { admin_unidade: false, pode_criar_usuarios_unidade: false }) }); }}>
                <option value="">Sem unidade vinculada</option>
                {opcoesUnidade.map(item => <option key={item.unidade.id} value={item.unidade.id}>{item.unidade.nome} ({item.siglaCompleta})</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="perm-tramitacao">Regra de tramitação</Label>
              <select id="perm-tramitacao" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm" value={perms.tramitacao_escopo} onChange={e => setPerms({ ...perms, tramitacao_escopo: e.target.value === 'unidade' ? 'unidade' : 'todos' })}>
                <option value="todos">Pode enviar para outros setores</option>
                <option value="unidade">Somente entre a unidade principal vinculada</option>
              </select>
            </div>
            <div>
              <Label htmlFor="perm-atribuicao">Atribuição assinatura</Label>
              <Textarea id="perm-atribuicao" rows={4} maxLength={600} className="mt-1" placeholder="conforme Art. 8, Art. 9, § 1°, da Portaria N° 1/CEMXXXIII/GCM/CCM/DIT, de 07 de dezembro de 2026" value={perms.atribuicao_assinatura} onChange={e => setPerms({ ...perms, atribuicao_assinatura: e.target.value })} />
              <p className="mt-1 text-xs text-muted-foreground">Aparece no final do carimbo de assinatura deste usuário. Em branco, usa “conforme Art. 25 da Portaria N° 1/CEMXXXIII/GCM/CCM/DIT, de 07 de dezembro de 2026”.</p>
            </div>
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-xs font-semibold text-muted-foreground">Gestão da unidade</p>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox disabled={!perms.unidade_id} checked={perms.admin_unidade} onCheckedChange={v => { const on = v === true; setPerms({ ...perms, admin_unidade: on, pode_criar_usuarios_unidade: on ? perms.pode_criar_usuarios_unidade : false }); }} />
                Administrador / gestor da unidade vinculada
              </label>
              {perms.admin_unidade && (
                <label className="flex items-center gap-2 pl-6 text-sm">
                  <Checkbox checked={perms.pode_criar_usuarios_unidade} onCheckedChange={v => setPerms({ ...perms, pode_criar_usuarios_unidade: v === true })} />
                  Pode criar usuários na unidade
                </label>
              )}
              {!perms.unidade_id && <p className="text-xs text-muted-foreground">Vincule uma unidade oficial acima para habilitar a gestão da unidade.</p>}
            </div>
            {([['pode_emitir', 'Pode emitir docs'], ['pode_assinar', 'Pode enviar solicitações de assinatura'], ['pode_comentar', 'Pode comentar nos docs'], ['ativo', 'Conta ativa (desmarque para bloquear o acesso)']] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <Checkbox checked={perms[k]} onCheckedChange={v => setPerms({ ...perms, [k]: v === true })} /> {l}
              </label>
            ))}
            <p className="text-xs text-muted-foreground">Desmarcando emissão, assinatura e comentários, a conta fica somente de visualização.</p>
            <Button disabled={busy} className="w-full" onClick={async () => { if (!editando) return; setBusy(true); try { await salvarPerms({ data: { id: editando.id, ...perms } }); toast.success('Permissões salvas'); setEditando(null); refetch(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Erro.'); } finally { setBusy(false); } }}>Salvar permissões</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
