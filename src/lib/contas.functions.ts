import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

async function exigirAdmin(context: { supabase: any; userId: string }) {
  const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (error || !admin) throw new Error('Acesso restrito.');
}

export const listarContas = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await exigirAdmin(context);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: usuarios, error } = await supabaseAdmin.auth.admin.listUsers({ perPage: 100 });
  if (error) throw new Error('Não foi possível listar as contas.');
  const [{ data: hub }, { data: roles }, { data: paineis }] = await Promise.all([
    supabaseAdmin.from('contas_hubstudio').select('seii_user_id').not('seii_user_id', 'is', null),
    supabaseAdmin.from('user_roles').select('user_id,role'),
    supabaseAdmin.from('paineis').select('user_id,nome,funcao,pode_emitir,pode_assinar,pode_comentar,ativo,tipo_painel,setor,responsavel,unidade_id,admin_unidade,pode_criar_usuarios_unidade,tramitacao_escopo,atribuicao_assinatura'),
  ]);
  const rolePor = new Map((roles ?? []).map(r => [r.user_id, r.role as string]));
  const comHub = new Set((hub ?? []).map(h => h.seii_user_id));
  const painelPor = new Map((paineis ?? []).map(p => [p.user_id, p]));
  return usuarios.users.map(u => ({
    id: u.id,
    email: u.email ?? '',
    role: rolePor.get(u.id) ?? '',
    painel: painelPor.get(u.id) ?? null,
    hub: comHub.has(u.id),
  }));
});

export const alterarEmail = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), email: z.string().email() }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, { email: data.email, email_confirm: true });
    if (error) throw new Error('Não foi possível alterar o e-mail.');
    await supabaseAdmin.from('contas_hubstudio').update({ email: data.email.toLowerCase() }).eq('seii_user_id', data.id);
    return { ok: true };
  });

export const alterarSenha = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), password: z.string().min(8).max(128) }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, { password: data.password });
    if (error) { const { mensagemSenha } = await import('./profile.functions'); throw new Error(mensagemSenha(error.message)); }
    return { ok: true };
  });

export const excluirConta = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), motivo: z.string().trim().min(3).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    if (data.id === context.userId) throw new Error('Você não pode excluir a própria conta.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [{ data: painel }, { data: usuario }] = await Promise.all([
      supabaseAdmin.from('paineis').select('nome,funcao,unidade_id').eq('user_id', data.id).maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(data.id),
    ]);
    const { error: erroHistorico } = await supabaseAdmin.from('historico_institucional').insert({
      entidade: 'conta', entidade_id: data.id, unidade_id: painel?.unidade_id ?? null, evento: 'Exclusão',
      nome: painel?.nome || usuario.user?.email || 'Conta', autor_id: context.userId,
      detalhes: { motivo: data.motivo, email: usuario.user?.email ?? '', funcao: painel?.funcao ?? '' },
    });
    if (erroHistorico) throw new Error('Não foi possível registrar o motivo no histórico.');
    await supabaseAdmin.from('paineis').delete().eq('user_id', data.id);
    await supabaseAdmin.from('user_roles').delete().eq('user_id', data.id);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (error) throw new Error('Não foi possível excluir a conta.');
    await supabaseAdmin.from('contas_hubstudio').delete().eq('seii_user_id', data.id);
    return { ok: true };
  });

export const atualizarPermissoes = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid(),
    tipo_painel: z.enum(['individual','setor']),
    setor: z.string().trim().max(200),
    responsavel: z.string().trim().max(200),
    nome: z.string().trim().max(200),
    funcao: z.string().trim().max(200),
    pode_emitir: z.boolean(),
    pode_assinar: z.boolean(),
    pode_comentar: z.boolean(),
    ativo: z.boolean(),
    unidade_id: z.string().uuid().nullable().optional(),
    admin_unidade: z.boolean().default(false),
    pode_criar_usuarios_unidade: z.boolean().default(false),
    tramitacao_escopo: z.enum(['unidade', 'todos']).default('todos'),
    atribuicao_assinatura: z.string().trim().max(600).default(''),
  }).refine(v => v.tipo_painel !== 'setor' || v.setor.length > 2, 'Informe o setor.')
    .refine(v => !v.admin_unidade || Boolean(v.unidade_id), 'Selecione uma unidade oficial para definir o gestor da unidade.')
    .parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    if (data.id === context.userId && (!data.ativo || !data.pode_emitir)) throw new Error('Sua própria conta não pode perder emissão nem ser desativada.');
    const { error } = await supabaseAdmin.from('paineis').upsert({
      user_id: data.id, tipo_painel: data.tipo_painel, setor: data.setor, responsavel: data.responsavel, nome: data.tipo_painel==='setor'?data.setor:(data.nome || 'Painel'), funcao: data.tipo_painel==='setor'?'Setor':(data.funcao || 'Painel'),
      pode_emitir: data.pode_emitir, pode_assinar: data.pode_assinar, pode_comentar: data.pode_comentar, ativo: data.ativo, ...(data.unidade_id !== undefined ? { unidade_id: data.unidade_id } : {}),
      admin_unidade: data.admin_unidade,
      pode_criar_usuarios_unidade: data.admin_unidade ? data.pode_criar_usuarios_unidade : false,
      tramitacao_escopo: data.tramitacao_escopo,
      atribuicao_assinatura: data.atribuicao_assinatura,
    });
    if (error) throw new Error('Não foi possível salvar as permissões.');
    return { ok: true };
  });
