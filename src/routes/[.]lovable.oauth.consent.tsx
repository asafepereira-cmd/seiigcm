import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import seiiEscola from "@/assets/seii-escola.png.asset.json";

const SCOPE_LABELS: Record<string, string> = {
  openid: "Confirmar sua identidade no SEII CEMXXXIII",
  profile: "Compartilhar seu perfil básico",
  email: "Compartilhar seu endereço de e-mail",
};

function formatScopeLabel(scope: string): string {
  return SCOPE_LABELS[scope] ?? `Permissão adicional solicitada: ${scope}`;
}

function formatRedirectHost(uri?: string): string | null {
  if (!uri) return null;
  try {
    return new URL(uri).origin;
  } catch {
    return uri;
  }
}

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Autorizar conexão — SEII CEMXXXIII" },
      { name: "description", content: "Autorize um aplicativo externo a conectar-se à sua conta no SEII CEMXXXIII." },
      { property: "og:title", content: "Autorizar conexão — SEII CEMXXXIII" },
      { property: "og:description", content: "Autorização de acesso externo ao SEII CEMXXXIII." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    authorization_id: typeof search["authorization_id"] === "string" ? search["authorization_id"].trim() : "",
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) {
      throw new Error("Solicitação de autorização ausente ou inválida.");
    }
    const { data } = await supabase.auth.getSession();
    const next = location.pathname + location.searchStr;
    if (!data.session) {
      throw redirect({ to: "/login", search: { next } });
    }
  },
  loader: async ({ location }) => {
    const authorizationId = new URLSearchParams(location.search).get("authorization_id")?.trim() ?? "";
    if (!authorizationId) {
      throw new Error("Solicitação de autorização ausente ou inválida.");
    }
    const [{ data: sessionData }, { data, error }] = await Promise.all([
      supabase.auth.getSession(),
      supabase.auth.oauth.getAuthorizationDetails(authorizationId),
    ]);
    if (error) throw error;
    if (!data) throw new Error("Esta solicitação de autorização expirou ou não foi encontrada.");
    if ("redirect_url" in data && data.redirect_url && !("client" in data && data.client)) {
      throw redirect({ href: data.redirect_url });
    }
    return {
      details: data,
      userEmail: sessionData.session?.user?.email ?? "",
      returnPath: location.pathname + location.searchStr,
    };
  },
  component: ConsentPage,
  errorComponent: ({ error }) => (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md rounded-xl border bg-card p-6 text-card-foreground shadow-paper">
        <h1 className="text-lg font-semibold">Não foi possível carregar a autorização</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "A solicitação de autorização é inválida ou expirou."}
        </p>
        <div className="mt-5">
          <Button asChild variant="outline" className="w-full">
            <a href="/home">Voltar ao SEII CEMXXXIII</a>
          </Button>
        </div>
      </div>
    </main>
  ),
});

function ConsentPage() {
  const { details, userEmail, returnPath } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState<"approve" | "deny" | "switch" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clientName = "client" in details && details.client?.name ? details.client.name : "Aplicativo externo";
  const redirectUri = "redirect_uri" in details ? details.redirect_uri : undefined;
  const redirectHost = formatRedirectHost(redirectUri);
  const rawScope = "scope" in details && typeof details.scope === "string" ? details.scope : "";
  const scopes = rawScope.split(/\s+/).filter(Boolean);

  async function decide(approve: boolean) {
    setError(null);
    setBusy(approve ? "approve" : "deny");
    const { data, error: actionError } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorization_id)
      : await supabase.auth.oauth.denyAuthorization(authorization_id);
    if (actionError) {
      setBusy(null);
      setError(actionError.message || "Não foi possível concluir a solicitação.");
      return;
    }
    const target = data?.redirect_url;
    if (!target) {
      setBusy(null);
      setError("O servidor de autorização não retornou um endereço de redirecionamento.");
      return;
    }
    window.location.href = target;
  }

  async function switchAccount() {
    setError(null);
    setBusy("switch");
    await supabase.auth.signOut();
    window.location.href = `/login?next=${encodeURIComponent(returnPath)}`;
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-lg rounded-xl border bg-card px-6 py-8 text-card-foreground shadow-paper sm:p-8">
        <div className="mb-6 flex justify-center">
          <img src={seiiEscola.url} alt="SEII CEMXXXIII" width={721} height={255} className="h-16 w-auto max-w-full object-contain" />
        </div>

        <h1 className="text-xl font-bold">Conectar {clientName} ao SEII CEMXXXIII</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Isso permite que {clientName} use o SEII CEMXXXIII como você e chame as ferramentas habilitadas enquanto sua sessão estiver ativa.
        </p>

        <div className="mt-5 space-y-3 rounded-lg border bg-muted/30 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Conta conectada</p>
              <p className="font-medium break-all">{userEmail || "Sessão autenticada"}</p>
            </div>
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={switchAccount}>
              Trocar conta
            </Button>
          </div>

          {redirectHost && (
            <div className="border-t pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Destino de retorno verificado</p>
              <p className="break-all text-foreground/90">{redirectHost}</p>
            </div>
          )}
        </div>

        {scopes.length > 0 && (
          <section className="mt-5">
            <h2 className="text-sm font-semibold">Dados de identidade solicitados</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {scopes.map((scope) => (
                <li key={scope}>{formatScopeLabel(scope)}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-5">
          <h2 className="text-sm font-semibold">Recursos disponíveis via integração</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Consultar documentos, processos, assinaturas pendentes e unidades a que sua conta tem acesso.</li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Isso não substitui as permissões nem as políticas de acesso do SEII CEMXXXIII.
          </p>
        </section>

        {error && (
          <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => decide(false)}>
            {busy === "deny" ? "Cancelando..." : "Cancelar conexão"}
          </Button>
          <Button type="button" disabled={busy !== null} onClick={() => decide(true)}>
            {busy === "approve" ? "Autorizando..." : "Aprovar conexão"}
          </Button>
        </div>
      </div>
    </main>
  );
}