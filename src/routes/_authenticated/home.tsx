import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { AlertCircle, ArrowRight, Building2, CheckCircle2, FileText, FolderOpen, PenLine } from 'lucide-react';
import { toast } from 'sonner';
import { AppHeader, AppFooter } from '@/components/AppHeader';
import { DocumentNotifications } from '@/components/DocumentNotifications';
import { DocumentViewer } from '@/components/DocumentViewer';
import { Button } from '@/components/ui/button';
import { getHomeResumo } from '@/lib/home.functions';
import { getAssignedRequest } from '@/lib/painel.functions';
import { formatarUltimoAcesso, rotuloPendencia, saudacaoPorHorario } from '@/lib/home';

const homeOptions = queryOptions({
  queryKey: ['home-resumo'],
  queryFn: () => getHomeResumo(),
  refetchInterval: 30_000,
  refetchOnWindowFocus: 'always',
});

export const Route = createFileRoute('/_authenticated/home')({
  loader: ({ context }) => context.queryClient.ensureQueryData(homeOptions),
  head: () => ({ meta: [
    { title: 'Home — SEII GCM' },
    { name: 'description', content: 'Página inicial do Sistema Eletrônico Interno de Informações do CEM XXXIII.' },
    { property: 'og:title', content: 'Home — SEII GCM' },
    { property: 'og:description', content: 'Página inicial do SEII GCM.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: Home,
});

function Home() {
  const { data } = useSuspenseQuery(homeOptions);
  const navigate = useNavigate();
  const abrirAssinatura = useServerFn(getAssignedRequest);
  const [viewDocId, setViewDocId] = useState<string | null>(null);
  const [abrindoId, setAbrindoId] = useState<string | null>(null);

  const saudacao = saudacaoPorHorario();
  const ultimoAcesso = formatarUltimoAcesso(data.ultimoAcesso);
  const unidadeDestino = data.admin ? '/unidades' : data.adminUnidade ? '/contas-unidade' : '/historico';
  const pendenciasVisiveis = data.pendencias.slice(0, 5);

  async function irParaAssinatura(solicitacaoId: string) {
    setAbrindoId(solicitacaoId);
    try {
      const { token } = await abrirAssinatura({ data: { id: solicitacaoId } });
      await navigate({ to: '/assinar/$token', params: { token } });
    } catch {
      toast.error('Não foi possível abrir o documento para assinatura.');
    } finally {
      setAbrindoId(null);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8">
        <header className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {saudacao}{data.nome ? `, ${data.nome}.` : '.'}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground/80">
            {data.unidadeSigla && data.unidadeNome ? (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Building2 className="h-4 w-4 shrink-0" />
                {data.unidadeSigla} — {data.unidadeNome}
              </span>
            ) : data.funcao ? (
              <span className="font-medium">{data.funcao}</span>
            ) : null}
            {ultimoAcesso && (
              <span className="text-foreground/70">
                {(data.unidadeSigla || data.funcao) ? '· ' : ''}Último acesso: {ultimoAcesso}
              </span>
            )}
          </div>
        </header>

        <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link to="/historico" className="group flex items-center gap-3 rounded-lg border bg-card p-4 text-card-foreground transition-colors hover:bg-accent">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-2xl font-bold leading-none">{data.contadores.documentos}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">Documentos</p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5" />
          </Link>

          <Link to="/processos" className="group flex items-center gap-3 rounded-lg border bg-card p-4 text-card-foreground transition-colors hover:bg-accent">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-2xl font-bold leading-none">{data.contadores.processos}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">Processos</p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5" />
          </Link>

          <Link to="/painel" className="group flex items-center gap-3 rounded-lg border bg-card p-4 text-card-foreground transition-colors hover:bg-accent">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${data.contadores.pendencias > 0 ? 'bg-status-developing text-status-ink' : 'bg-secondary text-primary'}`}>
              <AlertCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-2xl font-bold leading-none">{data.contadores.pendencias}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">Pendências</p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5" />
          </Link>

          <Link to={unidadeDestino} className="group flex items-center gap-3 rounded-lg border bg-card p-4 text-card-foreground transition-colors hover:bg-accent">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xl font-bold leading-none">{data.unidadeSigla ?? '—'}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">Unidade atual</p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </section>

        <section
          aria-labelledby="requer-atencao-titulo"
          className={`rounded-lg border bg-card p-4 text-card-foreground sm:p-5 ${pendenciasVisiveis.length > 0 ? 'border-l-4 border-l-status-developing' : ''}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {pendenciasVisiveis.length > 0 ? (
                <AlertCircle className="h-5 w-5 shrink-0 text-primary" />
              ) : (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />
              )}
              <h2 id="requer-atencao-titulo" className="text-sm font-bold uppercase tracking-wide">
                Requer sua atenção
              </h2>
            </div>
            {data.pendencias.length > pendenciasVisiveis.length && (
              <Link to="/painel" className="text-xs font-medium text-primary underline-offset-4 hover:underline">
                Ver todas ({data.pendencias.length})
              </Link>
            )}
          </div>

          {pendenciasVisiveis.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Nenhum documento aguardando sua assinatura no momento.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {pendenciasVisiveis.map(item => (
                <li key={item.solicitacaoId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {item.tipo} Nº {String(item.numero).padStart(3, '0')}/{item.ano} — {rotuloPendencia(item.finalidade)}
                    </p>
                    {item.assunto && <p className="truncate text-xs text-muted-foreground">{item.assunto}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => setViewDocId(item.documentoId)}>
                      Visualizar
                    </Button>
                    <Button size="sm" disabled={abrindoId === item.solicitacaoId} onClick={() => void irParaAssinatura(item.solicitacaoId)}>
                      <PenLine className="h-4 w-4" />
                      {abrindoId === item.solicitacaoId ? 'Abrindo...' : 'Assinar'}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <DocumentNotifications />
      </main>
      <AppFooter />
      <DocumentViewer id={viewDocId} onClose={() => setViewDocId(null)} />
    </div>
  );
}
