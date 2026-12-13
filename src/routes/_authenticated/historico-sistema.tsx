import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { AppHeader, AppFooter } from '@/components/AppHeader';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useRequireSession } from '@/hooks/use-session';

export const Route = createFileRoute('/_authenticated/historico-sistema')({
  head: () => ({ meta: [
    { title: 'Histórico do sistema — SEII GCM' },
    { name: 'description', content: 'Registro de criações, alterações, encerramentos e exclusões no SEII.' },
    { property: 'og:title', content: 'Histórico do sistema — SEII GCM' },
    { property: 'og:description', content: 'Registro de eventos de unidades, contas e documentos.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: HistoricoSistema,
});

type Registro = { id: string; entidade: string; evento: string; nome: string; autor_id: string | null; ocorrido_em: string; detalhes: unknown };
const ENTIDADE: Record<string, string> = { unidade: 'Unidade', conta: 'Conta', vinculo: 'Vínculo', integrante: 'Integrante', documento: 'Documento', pessoa: 'Cadastro' };

function motivoDe(detalhes: unknown) {
  if (!detalhes || typeof detalhes !== 'object') return '';
  const d = detalhes as Record<string, unknown>;
  const atual = d['atual'] && typeof d['atual'] === 'object' ? (d['atual'] as Record<string, unknown>)['motivo_encerramento'] : undefined;
  const motivo = d['motivo'] ?? atual;
  return typeof motivo === 'string' ? motivo : '';
}

function HistoricoSistema() {
  const { ready, isAdmin } = useRequireSession(false);
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [autores, setAutores] = useState<Record<string, string>>({});
  const [busca, setBusca] = useState('');
  useEffect(() => {
    if (!ready || !isAdmin) return;
    void Promise.all([
      supabase.from('historico_institucional').select('id,entidade,evento,nome,autor_id,ocorrido_em,detalhes').order('ocorrido_em', { ascending: false }).limit(300),
      supabase.from('paineis').select('user_id,nome'),
    ]).then(([h, p]) => { setRegistros((h.data ?? []) as Registro[]); setAutores(Object.fromEntries((p.data ?? []).map(x => [x.user_id, x.nome]))); });
  }, [ready, isAdmin]);
  if (!ready) return null;
  const q = busca.trim().toLocaleLowerCase('pt-BR');
  const visiveis = (registros ?? []).filter(r => !q || `${r.nome} ${r.evento} ${ENTIDADE[r.entidade] ?? r.entidade} ${motivoDe(r.detalhes)}`.toLocaleLowerCase('pt-BR').includes(q));
  return <div className="flex min-h-screen flex-col bg-background"><AppHeader />
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-4 px-4 py-8">
      <div><h1 className="text-2xl font-bold text-foreground">Histórico do sistema</h1><p className="mt-1 text-sm text-foreground/75">Criações, alterações, encerramentos e exclusões, com o motivo informado.</p></div>
      {!isAdmin ? <p className="rounded-lg border bg-card p-6 text-card-foreground">Disponível somente para o administrador.</p> : <>
        <Input aria-label="Buscar no histórico" placeholder="Buscar por nome, evento ou motivo" className="bg-card text-card-foreground" value={busca} onChange={e => setBusca(e.target.value)} />
        {registros === null ? <p className="text-foreground">Carregando…</p> : !visiveis.length ? <p className="text-foreground">Nenhum registro encontrado.</p> :
          <ul className="divide-y rounded-lg border bg-card text-card-foreground">{visiveis.map(r => <li key={r.id} className="space-y-0.5 p-3 text-sm">
            <p className="font-semibold break-words">{r.evento} — {ENTIDADE[r.entidade] ?? r.entidade}: {r.nome}</p>
            {motivoDe(r.detalhes) && <p className="break-words">Motivo: {motivoDe(r.detalhes)}</p>}
            <p className="text-xs text-muted-foreground">{new Date(r.ocorrido_em).toLocaleString('pt-BR')} · {r.autor_id ? autores[r.autor_id] ?? 'Conta removida' : 'Sistema'}</p>
          </li>)}</ul>}
      </>}
    </main><AppFooter /></div>;
}
