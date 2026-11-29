import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_documents",
  title: "Listar documentos",
  description: "Lista documentos do SEII CEMXXXIII acessíveis ao usuário autenticado, com filtros opcionais por status, tipo ou texto no assunto.",
  inputSchema: {
    status: z.enum(["desenvolvendo", "em_analise", "enviado", "assinado"]).optional().describe("Filtra pelo status atual do documento."),
    tipo: z.string().trim().min(1).max(80).optional().describe("Filtra pelo tipo de documento (ex.: OFÍCIO, MEMORANDO, ATA)."),
    busca: z.string().trim().min(1).max(120).optional().describe("Filtra documentos cujo assunto contém este texto."),
    limit: z.number().int().min(1).max(100).default(25).describe("Quantidade máxima de documentos retornados (1 a 100)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status, tipo, busca, limit }, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Autenticação obrigatória.");
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("documentos")
      .select("id, tipo, numero, ano, status, assunto, prioridade, prazo, processo_id, versao, emitido_em, created_at, updated_at")
      .order("ano", { ascending: false })
      .order("numero", { ascending: false })
      .limit(limit);

    if (status) query = query.eq("status", status);
    if (tipo) query = query.ilike("tipo", `%${tipo}%`);
    if (busca) query = query.ilike("assunto", `%${busca}%`);

    const { data, error } = await query;
    if (error) throw new ToolError(`Erro ao listar documentos: ${error.message}`);

    const documents = (data ?? []).map((doc) => ({
      id: doc.id,
      tipo: doc.tipo,
      numero: doc.numero,
      ano: doc.ano,
      identificacao: `${doc.tipo} Nº ${String(doc.numero).padStart(3, "0")}/${doc.ano}`,
      status: doc.status,
      assunto: doc.assunto,
      prioridade: doc.prioridade,
      prazo: doc.prazo,
      processo_id: doc.processo_id,
      versao: doc.versao,
      emitido_em: doc.emitido_em,
      created_at: doc.created_at,
      updated_at: doc.updated_at,
    }));

    const summary = documents.length === 0
      ? "Nenhum documento encontrado com os critérios informados."
      : documents.map((d) => `${d.identificacao} (${d.status}) — ${d.assunto} [id: ${d.id}]`).join("\n");

    return {
      content: [{ type: "text", text: summary }],
      structuredContent: { count: documents.length, documents },
    };
  },
});