import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_pending_signatures",
  title: "Listar assinaturas pendentes",
  description: "Lista documentos recebidos que aguardam assinatura ou ciência da conta autenticada.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Autenticação obrigatória.");
    const userId = ctx.getUserId();
    if (!userId) throw new ToolError("Usuário autenticado não identificado.");
    const supabase = supabaseForUser(ctx);

    const [{ data: roles }, { data: requests, error: reqError }, { data: docs, error: docsError }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase
        .from("solicitacoes_assinatura")
        .select("id, documento_id, versao, gestora, finalidade, assinado_em, created_at")
        .is("assinado_em", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("documentos")
        .select("id, tipo, numero, ano, assunto, status, prioridade, prazo, versao, criado_por"),
    ]);

    if (reqError) throw new ToolError(`Erro ao consultar solicitações: ${reqError.message}`);
    if (docsError) throw new ToolError(`Erro ao consultar documentos: ${docsError.message}`);

    const targets = new Set<string>([`user:${userId}`, ...(roles ?? []).map((r) => r.role)]);
    const docsById = new Map((docs ?? []).map((d) => [d.id, d]));

    const pending = (requests ?? [])
      .filter((r) => {
        const doc = docsById.get(r.documento_id);
        return Boolean(doc && doc.versao === r.versao && doc.criado_por !== userId && targets.has(r.gestora));
      })
      .map((r) => {
        const doc = docsById.get(r.documento_id)!;
        return {
          solicitacao_id: r.id,
          documento_id: doc.id,
          identificacao: `${doc.tipo} Nº ${String(doc.numero).padStart(3, "0")}/${doc.ano}`,
          assunto: doc.assunto,
          finalidade: r.finalidade,
          prioridade: doc.prioridade,
          prazo: doc.prazo,
          status: doc.status,
          solicitado_em: r.created_at,
        };
      });

    const text = pending.length === 0
      ? "Nenhuma assinatura pendente para sua conta."
      : pending.map((p) => `${p.identificacao} (${p.finalidade}, prioridade ${p.prioridade}) — ${p.assunto} [doc: ${p.documento_id}]`).join("\n");

    return {
      content: [{ type: "text", text }],
      structuredContent: { count: pending.length, pending },
    };
  },
});