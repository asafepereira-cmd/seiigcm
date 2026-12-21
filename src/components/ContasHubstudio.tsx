import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { criarContaHubstudio, definirContaHubstudioAtiva, listarContasHubstudio } from '@/lib/hubstudio.functions';
import { ATRIBUICOES_HUBSTUDIO, rotuloAtribuicaoHubstudio, type AtribuicaoHubstudio } from '@/lib/hubstudio';

const CHAVE = ['contas-hubstudio'];

export function ContasHubstudio() {
  const [aberto, setAberto] = useState(false);
  const listar = useServerFn(listarContasHubstudio);
  const criar = useServerFn(criarContaHubstudio);
  const definirAtiva = useServerFn(definirContaHubstudioAtiva);
  const queryClient = useQueryClient();
  const { data: contas = [], isPending, isError } = useQuery({ queryKey: CHAVE, queryFn: () => listar(), enabled: aberto });
  const [nome, setNome] = useState('');
  const [funcao, setFuncao] = useState('');
  const [atribuicao, setAtribuicao] = useState<AtribuicaoHubstudio>('solicitacoes');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await criar({ data: { nome, funcao, atribuicao, email, password: senha } });
      toast.success('Conta HUBSTUDIO criada. Entregue o e-mail e a senha ao titular.');
      setNome(''); setFuncao(''); setAtribuicao('solicitacoes'); setEmail(''); setSenha('');
      await queryClient.invalidateQueries({ queryKey: CHAVE });
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : 'Não foi possível criar a conta HUBSTUDIO.');
    } finally { setBusy(false); }
  }

  async function alternar(id: string, ativo: boolean) {
    try {
      await definirAtiva({ data: { id, ativo } });
      toast.success(ativo ? 'Conta reativada' : 'Conta desativada');
      await queryClient.invalidateQueries({ queryKey: CHAVE });
    } catch (erro) { toast.error(erro instanceof Error ? erro.message : 'Erro.'); }
  }

  return (
    <>
      <Button onClick={() => setAberto(true)}>Contas HUBSTUDIO</Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Contas HUBSTUDIO</DialogTitle>
            <DialogDescription>Contas de acesso ao sistema do Hub Studio. Elas não entram no SEII.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={enviar}>
            <div className="sm:col-span-2"><Label htmlFor="hs-nome">Nome completo</Label><Input id="hs-nome" required minLength={3} maxLength={200} value={nome} onChange={e => setNome(e.target.value)} /></div>
            <div><Label htmlFor="hs-funcao">Função</Label><Input id="hs-funcao" required minLength={2} maxLength={200} value={funcao} onChange={e => setFuncao(e.target.value)} /></div>
            <div><Label htmlFor="hs-atribuicao">Atribuição</Label>
              <select id="hs-atribuicao" className="mt-1 h-9 w-full rounded-md border bg-card px-2 text-sm text-card-foreground" value={atribuicao} onChange={e => setAtribuicao(e.target.value === 'solicitacoes_noticias' ? 'solicitacoes_noticias' : 'solicitacoes')}>
                <option value="solicitacoes">{ATRIBUICOES_HUBSTUDIO.solicitacoes}</option>
                <option value="solicitacoes_noticias">{ATRIBUICOES_HUBSTUDIO.solicitacoes_noticias}</option>
              </select>
            </div>
            <div><Label htmlFor="hs-email">E-mail institucional de acesso</Label><Input id="hs-email" type="text" inputMode="email" autoComplete="off" required maxLength={255} value={email} onChange={e => setEmail(e.target.value)} /></div>
            <div><Label htmlFor="hs-senha">Senha</Label><Input id="hs-senha" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={senha} onChange={e => setSenha(e.target.value)} /></div>
            <Button className="sm:col-span-2" disabled={busy} type="submit">{busy ? 'Aguarde...' : 'Criar conta HUBSTUDIO'}</Button>
          </form>
          <section className="space-y-2">
            <h3 className="text-sm font-bold">{isPending ? 'Carregando contas...' : isError ? 'Não foi possível carregar as contas.' : `${contas.length} conta(s) HUBSTUDIO`}</h3>
            <ul className="space-y-2">
              {contas.map(c => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{c.nome}</p>
                    <p className="truncate text-sm text-muted-foreground">{c.email} · {c.funcao}</p>
                    <p className="text-xs text-muted-foreground">{rotuloAtribuicaoHubstudio(c.atribuicao)} · {c.ativo ? 'Ativa' : 'Desativada'}</p>
                  </div>
                  <Button size="sm" variant="outline" className="shrink-0" onClick={() => void alternar(c.id, !c.ativo)}>{c.ativo ? 'Desativar' : 'Reativar'}</Button>
                </li>
              ))}
            </ul>
          </section>
        </DialogContent>
      </Dialog>
    </>
  );
}
