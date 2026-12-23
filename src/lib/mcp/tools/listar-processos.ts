import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { termoBuscaSeguro } from "../../seguranca";

export default defineTool({
  name: "list_processes",
  title: "Listar processos",
  description: "Lista processos administrativos do SEII CEMXXXIII acessíveis ao usuário autenticado.",
  inputSchema: {
    busca: z.string().trim().min(1).max(120).optional().describe("Filtra processos pelo tema ou assunto."),
    limit: z.number().int().min(1).max(100).default(25).describe("Quantidade máxima de processos retornados (1 a 100)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ busca, limit }, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Autenticação obrigatória.");
    const supabase = supabaseForUser(ctx);

    let query = supabase
      .from("processos")
      .select("id, numero, tema, assunto, descricao, aberto_em, encerrado_em, arquivado_em, created_at")
      .order("numero", { ascending: false })
      .limit(limit);

    const termo = busca ? termoBuscaSeguro(busca) : "";
    if (termo) {
      query = query.or(`tema.ilike.%${termo}%,assunto.ilike.%${termo}%`);
    }

    const { data, error } = await query;
    if (error) throw new ToolError(`Erro ao listar processos: ${error.message}`);

    const processes = (data ?? []).map((p) => {
      const ano = new Date(p.created_at).getFullYear();
      return {
        id: p.id,
        numero: p.numero,
        identificacao: `PROC. ${String(p.numero).padStart(3, "0")}/${ano}`,
        tema: p.tema,
        assunto: p.assunto,
        descricao: p.descricao,
        aberto_em: p.aberto_em,
        encerrado_em: p.encerrado_em,
        arquivado_em: p.arquivado_em,
        created_at: p.created_at,
      };
    });

    const text = processes.length === 0
      ? "Nenhum processo encontrado."
      : processes.map((p) => `${p.identificacao} — ${p.tema} (${p.assunto}) [id: ${p.id}]`).join("\n");

    return {
      content: [{ type: "text", text }],
      structuredContent: { count: processes.length, processes },
    };
  },
});