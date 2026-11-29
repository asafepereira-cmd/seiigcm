import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_units",
  title: "Listar unidades",
  description: "Lista as unidades organizacionais cadastradas no SEII CEMXXXIII com suas siglas e permissões de emissão e recebimento.",
  inputSchema: {
    apenas_ativas: z.boolean().default(true).describe("Quando verdadeiro, retorna apenas unidades ativas."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ apenas_ativas }, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Autenticação obrigatória.");
    const supabase = supabaseForUser(ctx);

    let query = supabase
      .from("unidades")
      .select("id, nome, sigla, pai_id, ativa, pode_emitir, pode_receber")
      .order("nome", { ascending: true });

    if (apenas_ativas) query = query.eq("ativa", true);

    const { data, error } = await query;
    if (error) throw new ToolError(`Erro ao listar unidades: ${error.message}`);

    const units = (data ?? []).map((u) => ({
      id: u.id,
      nome: u.nome,
      sigla: u.sigla,
      pai_id: u.pai_id,
      ativa: u.ativa,
      pode_emitir: u.pode_emitir,
      pode_receber: u.pode_receber,
    }));

    const text = units.length === 0
      ? "Nenhuma unidade encontrada."
      : units.map((u) => `${u.sigla} — ${u.nome} (emite: ${u.pode_emitir ? "sim" : "não"}, recebe: ${u.pode_receber ? "sim" : "não"}) [id: ${u.id}]`).join("\n");

    return {
      content: [{ type: "text", text }],
      structuredContent: { count: units.length, units },
    };
  },
});