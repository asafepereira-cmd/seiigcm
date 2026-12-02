import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { ordenarUnidadesHierarquia, unidadePermite, type Unidade } from './unidades';

type AuthContext = { supabase: any; userId: string };

async function exigirAdmin(context: AuthContext) {
  const { data, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (error || !data) throw new Error('Acesso restrito ao administrador.');
}

export const listarUnidadesEmissao = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data: admin, error: adminError }, { data: unidadesData, error: unidadesError }, { data: vinculos, error: vinculosError }] = await Promise.all([
      context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
      context.supabase.from('unidades').select('id,nome,sigla,pai_id,ativa,pode_emitir,pode_receber').order('nome').limit(500),
      context.supabase.from('usuario_unidades').select('unidade_id,admin_unidade').eq('user_id', context.userId),
    ]);
    if (adminError || unidadesError || vinculosError) throw new Error('Não foi possível carregar suas unidades de emissão.');
    const unidades = (unidadesData ?? []) as Unidade[];
    const porUnidade = new Map((vinculos ?? []).map(v => [v.unidade_id, v.admin_unidade]));
    return {
      unidades: ordenarUnidadesHierarquia(unidades)
        .filter(item => unidadePermite(item.unidade.id, unidades, 'emitir') && (admin || porUnidade.has(item.unidade.id)))
        .map(item => ({ ...item.unidade, nivel: item.nivel, siglaCompleta: item.siglaCompleta, podePortaria: Boolean(admin || porUnidade.get(item.unidade.id)) })),
    };
  });

export const alternarVinculoContaUnidade = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ userId: z.string().uuid(), unidadeId: z.string().uuid(), vinculado: z.boolean() }).parse(value))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    if (data.vinculado) {
      const { error } = await supabaseAdmin.from('usuario_unidades').upsert({ user_id: data.userId, unidade_id: data.unidadeId });
      if (error) throw new Error('Não foi possível vincular a conta à unidade.');
      const { data: painel } = await supabaseAdmin.from('paineis').select('unidade_id').eq('user_id', data.userId).maybeSingle();
      if (painel && !painel.unidade_id) {
        const { error: primaryError } = await supabaseAdmin.from('paineis').update({ unidade_id: data.unidadeId }).eq('user_id', data.userId);
        if (primaryError) throw new Error('O vínculo foi criado, mas não foi possível definir a unidade principal.');
      }
      return { ok: true };
    }
    const { error } = await supabaseAdmin.from('usuario_unidades').delete().eq('user_id', data.userId).eq('unidade_id', data.unidadeId);
    if (error) throw new Error('Não foi possível remover o vínculo da conta.');
    const { data: painel } = await supabaseAdmin.from('paineis').select('unidade_id').eq('user_id', data.userId).maybeSingle();
    if (painel?.unidade_id === data.unidadeId) {
      const { data: restante } = await supabaseAdmin.from('usuario_unidades').select('unidade_id,admin_unidade').eq('user_id', data.userId).order('created_at').limit(1).maybeSingle();
      const { error: primaryError } = await supabaseAdmin.from('paineis').update({
        unidade_id: restante?.unidade_id ?? null,
        admin_unidade: restante?.admin_unidade ?? false,
        ...(restante ? {} : { pode_criar_usuarios_unidade: false }),
      }).eq('user_id', data.userId);
      if (primaryError) throw new Error('O vínculo foi removido, mas não foi possível atualizar a unidade principal.');
    }
    return { ok: true };
  });
