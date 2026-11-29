import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "get_document",
  title: "Consultar documento",
  description: "Obtém os detalhes de um documento específico pelo ID, incluindo metadados, texto principal e solicitações de assinatura da versão atual.",
  inputSchema: {
    id: z.string().uuid().describe("ID (UUID) do documento a consultar."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Autenticação obrigatória.");
    const supabase = supabaseForUser(ctx);

    const { data: doc, error } = await supabase
      .from("documentos")
      .select("id, tipo, numero, ano, status, assunto, prioridade, prazo, processo_id, versao, emitido_em, created_at, updated_at, dados")
      .eq("id", id)
      .maybeSingle();

    if (error) throw new ToolError(`Erro ao consultar documento: ${error.message}`);
    if (!doc) throw new ToolError("Documento não encontrado ou sem permissão de acesso.");

    const { data: signRequests } = await supabase
      .from("solicitacoes_assinatura")
      .select("id, gestora, finalidade, decisao, signatario_nome, signatario_funcao, assinado_em, observacoes, versao")
      .eq("documento_id", doc.id)
      .eq("versao", doc.versao)
      .order("created_at", { ascending: true });

    const dados = (doc.dados && typeof doc.dados === "object" && !Array.isArray(doc.dados)
      ? doc.dados
      : {}) as Record<string, unknown>;
    const corpo = typeof dados["corpo"] === "string" ? dados["corpo"] : "";
    const de = typeof dados["de"] === "string" ? dados["de"] : null;
    const para = typeof dados["para"] === "string" ? dados["para"] : null;
    const assinante = typeof dados["assinante"] === "string" ? dados["assinante"] : null;
    const cargo = typeof dados["cargo"] === "string" ? dados["cargo"] : null;

    const assinaturas = (signRequests ?? []).map((s) => ({
      id: s.id,
      destinatario: s.gestora,
      finalidade: s.finalidade,
      decisao: s.decisao,
      signatario_nome: s.signatario_nome,
      signatario_funcao: s.signatario_funcao,
      assinado_em: s.assinado_em,
      observacoes: s.observacoes,
    }));

    const identificacao = `${doc.tipo} Nº ${String(doc.numero).padStart(3, "0")}/${doc.ano}`;
    const documentJson = {
      id: doc.id,
      identificacao,
      tipo: doc.tipo,
      numero: doc.numero,
      ano: doc.ano,
      status: doc.status,
      versao: doc.versao,
      assunto: doc.assunto,
      prioridade: doc.prioridade,
      prazo: doc.prazo,
      processo_id: doc.processo_id,
      de,
      para,
      assinante,
      cargo,
      corpo,
      emitido_em: doc.emitido_em,
      created_at: doc.created_at,
      updated_at: doc.updated_at,
      assinaturas,
    };

    const text = [
      `${identificacao} — ${doc.assunto}`,
      `Status: ${doc.status} | Versão: ${doc.versao}`,
      de ? `De: ${de}` : null,
      para ? `Para: ${para}` : null,
      corpo ? `\n${corpo}` : null,
      assinaturas.length > 0
        ? `\nAssinaturas (${assinaturas.length}): ${assinaturas.map((a) => `${a.signatario_nome ?? a.destinatario}: ${a.assinado_em ? (a.decisao ?? "assinado") : "pendente"}`).join("; ")}`
        : null,
    ].filter(Boolean).join("\n");

    return {
      content: [{ type: "text", text }],
      structuredContent: { document: documentJson },
    };
  },
});