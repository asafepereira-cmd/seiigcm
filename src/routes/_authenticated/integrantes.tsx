import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, FileStack, UsersRound } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { MemberDirectory } from '@/components/MemberDirectory';
import { MinutaModels } from '@/components/MinutaModels';
import { useRequireSession } from '@/hooks/use-session';
import { consultarAcessoGestao } from '@/lib/integrantes.functions';

type Secao = 'pessoas' | 'modelos';

export const Route = createFileRoute('/_authenticated/integrantes')({
  validateSearch: (search: Record<string, unknown>): { secao?: Secao } => {
    const secao = search['secao'];
    return secao === 'pessoas' || secao === 'modelos' ? { secao } : {};
  },
  head: () => ({ meta: [
    { title: 'Gestão SEII — SEII GCM' },
    { name: 'description', content: 'Cadastro de pessoas e integrantes e módulo de minutas e documentos do CEM XXXIII.' },
    { property: 'og:title', content: 'Gestão SEII — SEII GCM' },
    { property: 'og:description', content: 'Cadastros e modelos de documentos para assinatura física ou digital.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: GestaoSeii,
});

const cardClass = 'group flex flex-col gap-3 rounded-lg border bg-card p-6 text-left text-card-foreground transition-colors hover:border-primary focus-visible:border-primary focus-visible:outline-hidden';

function GestaoSeii() {
  const { ready } = useRequireSession(false);
  const { secao } = Route.useSearch();
  const consultar = useServerFn(consultarAcessoGestao);
  const { data: acesso } = useQuery({ queryKey: ['acesso-gestao'], queryFn: () => consultar(), enabled: ready });
  if (!ready) return null;
  const podePessoas = Boolean(acesso?.admin || acesso?.gestorUnidade);
  const titulo = secao === 'pessoas' ? 'Cadastro de pessoas e integrantes' : secao === 'modelos' ? 'Módulo de minutas e documentos' : 'Gestão SEII';
  return <div className="min-h-screen"><AppHeader /><main className="mx-auto max-w-7xl px-4 py-8">
    {secao && <Link to="/integrantes" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Gestão SEII</Link>}
    <h1 className="mb-6 text-2xl font-bold text-foreground">{titulo}</h1>
    {!secao ? <div className="grid gap-4 md:grid-cols-2">
      {podePessoas && <Link to="/integrantes" search={{ secao: 'pessoas' }} className={cardClass}>
        <UsersRound className="h-8 w-8 text-primary" />
        <h2 className="text-lg font-bold">CADASTRO DE PESSOAS E INTEGRANTES</h2>
        <p className="text-sm text-muted-foreground">Usuários, parceiros e integrantes cadastrados, com ficha, anexos e histórico.</p>
      </Link>}
      <Link to="/integrantes" search={{ secao: 'modelos' }} className={cardClass}>
        <FileStack className="h-8 w-8 text-primary" />
        <h2 className="text-lg font-bold">MÓDULO DE MINUTAS E DOCUMENTOS</h2>
        <p className="text-sm text-muted-foreground">Modelos numerados para gerar documentos de assinatura física ou digital.</p>
      </Link>
    </div> : secao === 'modelos' ? <MinutaModels />
      : !acesso ? <p className="py-10 text-center">Carregando…</p>
      : podePessoas ? <MemberDirectory />
      : <section className="rounded-lg border bg-card p-6 text-card-foreground"><h2 className="font-semibold">Acesso restrito</h2><p className="mt-2 text-sm text-muted-foreground">Este cadastro está disponível para o administrador e para administradores de unidade.</p></section>}
  </main></div>;
}
