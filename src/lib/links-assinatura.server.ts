import type { SupabaseClient } from '@supabase/supabase-js';

type Contexto = { supabase: SupabaseClient<any>; userId: string };

/** O código do link nunca é lido pelas contas: o servidor o entrega só depois de conferir o direito de quem pede. */
async function lerTokens(filtro: { id: string } | { documento_id: string }) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const consulta = supabaseAdmin.from('solicitacoes_assinatura').select('id,gestora,signatario_nome,token,assinado_em,versao,finalidade');
  const { data, error } = 'id' in filtro ? await consulta.eq('id', filtro.id) : await consulta.eq('documento_id', filtro.documento_id);
  if (error) throw new Error('Não foi possível consultar os links de assinatura.');
  return data ?? [];
}

/** Link de uma solicitação, somente para a conta indicada como signatária. */
export async function tokenDaSolicitacaoAtribuida(context: Contexto, id: string) {
  const [{ data: sol }, { data: papeis }] = await Promise.all([
    context.supabase.from('solicitacoes_assinatura').select('id,gestora').eq('id', id).maybeSingle(),
    context.supabase.from('user_roles').select('role').eq('user_id', context.userId),
  ]);
  const destinos = new Set([`user:${context.userId}`, ...((papeis ?? []) as { role: string }[]).map(p => p.role)]);
  if (!sol || !destinos.has(sol.gestora as string)) throw new Error('Solicitação não disponível.');
  const token = (await lerTokens({ id }))[0]?.token;
  if (!token) throw new Error('Solicitação não disponível.');
  return token;
}

/** Links de um documento, somente para o autor do documento ou o administrador. */
export async function linksDoDocumento(context: Contexto, documentoId: string) {
  const [{ data: doc }, { data: admin }] = await Promise.all([
    context.supabase.from('documentos').select('id,criado_por').eq('id', documentoId).maybeSingle(),
    context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
  ]);
  if (!doc || (doc.criado_por !== context.userId && !admin)) throw new Error('Documento indisponível.');
  return lerTokens({ documento_id: documentoId });
}
