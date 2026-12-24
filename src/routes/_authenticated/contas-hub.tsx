import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { toast } from 'sonner';
import { AppHeader, AppFooter } from '@/components/AppHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MotivoDialog, type PedidoMotivo } from '@/components/MotivoDialog';
import { alterarEmailHubstudio, alterarSenhaHubstudio, criarContaHubstudio, definirContaHubstudioAtiva, excluirContaHubstudio, listarContasHubstudio } from '@/lib/hubstudio.functions';
import { ATRIBUICOES_HUBSTUDIO, rotuloAtribuicaoHubstudio, type AtribuicaoHubstudio } from '@/lib/hubstudio';

const options = queryOptions({ queryKey: ['contas-hubstudio'], queryFn: () => listarContasHubstudio() });

export const Route = createFileRoute('/_authenticated/contas-hub')({
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  head: () => ({ meta: [
    { title: 'Contas HUBSTUDIO — SEII GCM' },
    { name: 'description', content: 'Gestão das contas de acesso ao Hub Studio.' },
    { property: 'og:title', content: 'Contas HUBSTUDIO — SEII GCM' },
    { property: 'og:description', content: 'Gestão das contas de acesso ao Hub Studio.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: ContasHub,
});

const mensagem = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro.');

function ContasHub() {
  const { data: contas } = useSuspenseQuery(options);
  const queryClient = useQueryClient();
  const recarregar = () => Promise.all([queryClient.invalidateQueries({ queryKey: options.queryKey }), queryClient.invalidateQueries({ queryKey: ['contas'] })]);
  const criar = useServerFn(criarContaHubstudio);
  const definirAtiva = useServerFn(definirContaHubstudioAtiva);
  const mudarEmail = useServerFn(alterarEmailHubstudio);
  const mudarSenha = useServerFn(alterarSenhaHubstudio);
  const excluir = useServerFn(excluirContaHubstudio);
  const [nome, setNome] = useState('');
  const [funcao, setFuncao] = useState('');
  const [atribuicao, setAtribuicao] = useState<AtribuicaoHubstudio>('solicitacoes');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);
  const [emailId, setEmailId] = useState<string | null>(null);
  const [senhaId, setSenhaId] = useState<string | null>(null);
  const [valor, setValor] = useState('');
  const [exclusao, setExclusao] = useState<PedidoMotivo | null>(null);

  async function executar(acao: () => Promise<unknown>, sucesso: string, depois?: () => void) {
    setBusy(true);
    try { await acao(); toast.success(sucesso); depois?.(); await recarregar(); }
    catch (e) { toast.error(mensagem(e)); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8">
        <Link to="/contas" className="text-sm font-semibold text-foreground underline-offset-4 hover:underline">← Painel de contas do SEII</Link>
        <h1 className="text-2xl font-bold text-foreground">Contas HUBSTUDIO</h1>
        <p className="text-foreground/80">{contas.length} conta(s) com acesso ao Hub Studio.</p>
        <section className="space-y-4 rounded-lg bg-card p-4 text-card-foreground">
          <h2 className="text-lg font-bold">Cadastro de nova conta</h2>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void executar(() => criar({ data: { nome, funcao, atribuicao, email, password: senha } }), 'Conta HUBSTUDIO criada. Entregue o e-mail e a senha ao titular.', () => { setNome(''); setFuncao(''); setAtribuicao('solicitacoes'); setEmail(''); setSenha(''); }); }}>
            <div className="sm:col-span-2"><Label htmlFor="hs-nome">Nome completo</Label><Input id="hs-nome" className="bg-card text-card-foreground" required minLength={3} maxLength={200} value={nome} onChange={e => setNome(e.target.value)} /></div>
            <div><Label htmlFor="hs-funcao">Função</Label><Input id="hs-funcao" className="bg-card text-card-foreground" required minLength={2} maxLength={200} value={funcao} onChange={e => setFuncao(e.target.value)} /></div>
            <div><Label htmlFor="hs-atribuicao">Atribuição</Label>
              <select id="hs-atribuicao" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm text-card-foreground" value={atribuicao} onChange={e => setAtribuicao(e.target.value === 'solicitacoes_noticias' ? 'solicitacoes_noticias' : 'solicitacoes')}>
                <option value="solicitacoes">{ATRIBUICOES_HUBSTUDIO.solicitacoes}</option>
                <option value="solicitacoes_noticias">{ATRIBUICOES_HUBSTUDIO.solicitacoes_noticias}</option>
              </select>
            </div>
            <div><Label htmlFor="hs-email">E-mail institucional de acesso</Label><Input id="hs-email" className="bg-card text-card-foreground" type="text" inputMode="email" autoComplete="off" required maxLength={255} value={email} onChange={e => setEmail(e.target.value)} /></div>
            <div><Label htmlFor="hs-senha">Senha</Label><Input id="hs-senha" className="bg-card text-card-foreground" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={senha} onChange={e => setSenha(e.target.value)} /></div>
            <Button disabled={busy} type="submit">{busy ? 'Aguarde...' : 'Cadastrar conta'}</Button>
          </form>
        </section>
        <ul className="space-y-3">
          {contas.map(c => (
            <li key={c.id} className="space-y-3 rounded-lg bg-card p-4 text-card-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <div className="mr-auto min-w-0">
                  <p className="truncate font-bold">{c.nome}</p>
                  <p className="truncate text-sm text-muted-foreground">{c.email} · {c.funcao}</p>
                  <p className="text-xs text-muted-foreground">{c.ativo ? 'Ativa' : 'Desativada'} · {rotuloAtribuicaoHubstudio(c.atribuicao)}{c.acesso_seii ? ' · Mesmo acesso do SEII' : ''}</p>
                </div>
                {!c.acesso_seii && <>
                  <Button size="sm" variant="outline" onClick={() => { setEmailId(c.id); setValor(c.email); }}>Alterar e-mail</Button>
                  <Button size="sm" variant="outline" onClick={() => { setSenhaId(c.id); setValor(''); }}>Alterar senha</Button>
                </>}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void executar(() => definirAtiva({ data: { id: c.id, ativo: !c.ativo } }), c.ativo ? 'Conta desativada' : 'Conta reativada')}>{c.ativo ? 'Desativar' : 'Reativar'}</Button>
                <Button size="sm" variant="destructive" onClick={() => setExclusao({ titulo: `Excluir a conta HUBSTUDIO ${c.email}`, confirmar: async motivo => { await excluir({ data: { id: c.id, motivo } }); toast.success('Conta excluída'); await recarregar(); } })}>Excluir</Button>
              </div>
            </li>
          ))}
        </ul>
      </main>
      <AppFooter />
      <MotivoDialog pedido={exclusao} onClose={() => setExclusao(null)} />

      <Dialog open={!!emailId} onOpenChange={o => !o && setEmailId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Alterar e-mail</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="hs-novo-email">Novo e-mail</Label><Input id="hs-novo-email" type="email" value={valor} onChange={e => setValor(e.target.value)} /></div>
            <Button disabled={busy} className="w-full" onClick={() => { if (emailId) void executar(() => mudarEmail({ data: { id: emailId, email: valor } }), 'E-mail alterado', () => setEmailId(null)); }}>Salvar</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!senhaId} onOpenChange={o => !o && setSenhaId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Alterar senha</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="hs-nova-senha">Nova senha (mín. 8)</Label><Input id="hs-nova-senha" type="password" minLength={8} value={valor} onChange={e => setValor(e.target.value)} /></div>
            <Button disabled={busy || valor.length < 8} className="w-full" onClick={() => { if (senhaId) void executar(() => mudarSenha({ data: { id: senhaId, password: valor } }), 'Senha alterada. Entregue a nova senha ao titular.', () => setSenhaId(null)); }}>Salvar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
