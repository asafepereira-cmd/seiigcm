import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { RichNode } from './rich-text';
import { normalizarCampos, normalizarConfig, TIPOS_CAMPO_MODELO, type ModeloMinuta } from './modelos-minuta';

type AuthContext = { supabase: any; userId: string };
async function ehAdmin(context: AuthContext) {
  const { data } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  return Boolean(data);
}

const modeloSchema = z.object({
  id: z.string().uuid().optional(),
  numero: z.number().int().min(1).max(999),
  titulo: z.string().trim().min(2).max(200),
  campos: z.array(z.object({
    chave: z.string().regex(/^[a-z0-9_]{1,40}$/),
    rotulo: z.string().trim().min(1).max(100),
    tipo: z.enum(TIPOS_CAMPO_MODELO),
  })).max(40),
  texto: z.string().max(60000),
  configuracao: z.object({
    textoFormatado: z.custom<RichNode>(v => { const node = v as Partial<RichNode> | null; return Boolean(node && typeof node === 'object' && node.type === 'doc' && Array.isArray(node.content) && JSON.stringify(node).length <= 300000); }).optional(),
    dataFormato: z.enum(['extenso', 'numerica']).optional(),
    dataAlinhamento: z.enum(['left', 'center', 'right']).optional(),
    dataNegrito: z.boolean().optional(),
    dataPosicao: z.enum(['inicio', 'final']).optional(),
    espacamento: z.number().min(1).max(2.5),
    alinhamento: z.enum(['justify', 'left']),
    assinaturas: z.array(z.object({ nome: z.string().trim().max(200), funcao: z.string().trim().max(200) })).max(8),
  }),
});

export const listarModelosMinuta = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [admin, { data, error }] = await Promise.all([
    ehAdmin(context),
    context.supabase.from('modelos_minuta').select('id,numero,titulo,campos,texto,configuracao').order('numero').limit(999),
  ]);
  if (error) throw new Error('Não foi possível consultar os modelos.');
  const modelos: ModeloMinuta[] = (data ?? []).map((m: any) => ({ id: m.id, numero: m.numero, titulo: m.titulo, campos: normalizarCampos(m.campos), texto: m.texto, configuracao: normalizarConfig(m.configuracao) }));
  return { admin, modelos };
});

export const salvarModeloMinuta = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => modeloSchema.parse(value)).handler(async ({ data, context }) => {
    if (!await ehAdmin(context)) throw new Error('Somente o administrador cria ou altera modelos.');
    if (new Set(data.campos.map(c => c.chave)).size !== data.campos.length) throw new Error('Há campos repetidos no formulário.');
    const { id, ...campos } = data;
    const consulta = id
      ? context.supabase.from('modelos_minuta').update({ ...campos, updated_at: new Date().toISOString() }).eq('id', id)
      : context.supabase.from('modelos_minuta').insert({ ...campos, criado_por: context.userId });
    const { data: salvo, error } = await consulta.select('id').single();
    if (error?.code === '23505') throw new Error('Já existe um modelo com esse número.');
    if (error || !salvo) throw new Error('Não foi possível salvar o modelo.');
    return { id: salvo.id as string };
  });

export const excluirModeloMinuta = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ id: z.string().uuid(), motivo: z.string().trim().min(3).max(300) }).parse(value))
  .handler(async ({ data, context }) => {
    if (!await ehAdmin(context)) throw new Error('Somente o administrador exclui modelos.');
    const { data: modelo, error } = await context.supabase.from('modelos_minuta').select('id,numero,titulo').eq('id', data.id).single();
    if (error || !modelo) throw new Error('Modelo não encontrado.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error: erroHistorico } = await supabaseAdmin.from('historico_institucional').insert({
      entidade: 'modelo', entidade_id: modelo.id, evento: 'Exclusão', nome: `${String(modelo.numero).padStart(3, '0')} - ${modelo.titulo}`,
      autor_id: context.userId, detalhes: { motivo: data.motivo },
    });
    if (erroHistorico) throw new Error('Não foi possível registrar o motivo no histórico.');
    const { error: erroExclusao } = await context.supabase.from('modelos_minuta').delete().eq('id', data.id);
    if (erroExclusao) throw new Error('Não foi possível excluir o modelo.');
    return { ok: true };
  });
