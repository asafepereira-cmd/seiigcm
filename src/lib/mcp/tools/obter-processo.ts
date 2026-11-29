import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "get_process",
  title: "Consultar processo",
  description: "Obtém os detalhes de um processo administrativo pelo ID, incluindo seus documentos vinculados e lista de anexos.",
  inputSchema: {
    id: z.string().uuid().describe("ID (UUID) do processo a consultar."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Autenticação obrigatória.");
    const supabase = supabaseForUser(ctx);

    const { data: proc, error } = await supabase
      .from("processos")
      .select("id, numero, tema, assunto, descricao, aberto_em, encerrado_em, arquivado_em, created_at")
      .eq("id", id)
      .maybeSingle();

    if (error) throw new ToolError(`Erro ao consultar processo: ${error.message}`);
    if (!proc) throw new ToolError("Processo não encontrado ou sem permissão de acesso.");

    const [{ data: docs }, { data: anexos }] = await Promise.all([
      supabase
        .from("documentos")
        .select("id, tipo, numero, ano, status, assunto, versao, created_at")
        .eq("processo_id", proc.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("processo_anexos")
        .select("id, nome, created_at")
        .eq("processo_id", proc.id)
        .order("created_at", { ascending: true }),
    ]);

    const ano = new Date(proc.created_at).getFullYear();
    const identificacao = `PROC. ${String(proc.numero).padStart(3, "0")}/${ano}`;
    const documents = (docs ?? []).map((d) => ({
      id: d.id,
      identificacao: `${d.tipo} Nº ${String(d.numero).padStart(3, "0")}/${d.ano}`,
      status: d.status,
      assunto: d.assunto,
      versao: d.versao,
      created_at: d.created_at,
    }));
    const attachments = (anexos ?? []).map((a) => ({
      id: a.id,
      nome: a.nome,
      created_at: a.created_at,
    }));

    const processJson = {
      id: proc.id,
      numero: proc.numero,
      identificacao,
      tema: proc.tema,
      assunto: proc.assunto,
      descricao: proc.descricao,
      aberto_em: proc.aberto_em,
      encerrado_em: proc.encerrado_em,
      arquivado_em: proc.arquivado_em,
      created_at: proc.created_at,
      documents,
      attachments,
    };

    const text = [
      `${identificacao} — ${proc.tema}`,
      `Assunto: ${proc.assunto}`,
      proc.descricao ? `Descrição: ${proc.descricao}` : null,
      `Documentos vinculados: ${documents.length}`,
      ...documents.map((d) => `- ${d.identificacao} (${d.status}): ${d.assunto} [id: ${d.id}]`),
      attachments.length > 0 ? `Anexos: ${attachments.map((a) => a.nome).join(", ")}` : null,
    ].filter(Boolean).join("\n");

    return {
      content: [{ type: "text", text }],
      structuredContent: { process: processJson },
    };
  },
});