import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { alteraPropriaAssinatura } from './seguranca';
import { descendentesUnidade, siglaUnidade, type TramitacaoEscopo, type Unidade } from './unidades';

type AuthContext = { supabase: any; userId: string };

async function exigirGestorUnidade(context: AuthContext) {
  const [{ data: admin }, { data: painel, error: painelError }, { data: unidadesData, error: unidadesError }] = await Promise.all([
    context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
    context.supabase
      .from('paineis')
      .select('unidade_id,ativo,admin_unidade,pode_criar_usuarios_unidade,tramitacao_escopo')
      .eq('user_id', context.userId)
      .maybeSingle(),
    context.supabase
      .from('unidades')
      .select('id,nome,sigla,pai_id,ativa,pode_emitir,pode_receber')
      .order('nome')
      .limit(500),
  ]);
  if (painelError || unidadesError) throw new Error('Não foi possível conferir o acesso à unidade.');
  const isAdmin = Boolean(admin);
  if (!painel?.unidade_id || painel.ativo === false || (!painel.admin_unidade && !isAdmin)) {
    throw new Error('Acesso restrito ao gestor da unidade.');
  }
  const unidades = (unidadesData ?? []) as Unidade[];
  const unidade = unidades.find(u => u.id === painel.unidade_id);
  if (!unidade) throw new Error('Unidade vinculada não encontrada.');
  const escopoIds = descendentesUnidade(unidade.id, unidades);
  const subunidades = unidades.filter(u => escopoIds.has(u.id));
  return {
    isAdmin,
    unidade,
    unidades,
    subunidades,
    escopoIds,
    podeCriar: isAdmin || Boolean(painel.pode_criar_usuarios_unidade),
    tramitacaoEscopo: (isAdmin ? 'todos' : painel.tramitacao_escopo === 'unidade' ? 'unidade' : 'todos') as TramitacaoEscopo,
  };
}

export const listarContasUnidade = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const gestor = await exigirGestorUnidade(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const ids = Array.from(gestor.escopoIds);
    const [{ data: paineis, error: paineisError }, { data: roles }, { data: usuarios, error: usuariosError }] = await Promise.all([
      supabaseAdmin
        .from('paineis')
        .select('user_id,nome,funcao,pode_emitir,pode_assinar,pode_comentar,ativo,tipo_painel,setor,responsavel,unidade_id,admin_unidade,pode_criar_usuarios_unidade,tramitacao_escopo')
        .in('unidade_id', ids)
        .order('nome'),
      supabaseAdmin.from('user_roles').select('user_id,role'),
      supabaseAdmin.auth.admin.listUsers({ perPage: 200 }),
    ]);
    if (paineisError || usuariosError) throw new Error('Não foi possível carregar as contas da unidade.');
    const rolePor = new Map((roles ?? []).map(r => [r.user_id, r.role as string]));
    const emailPor = new Map((usuarios.users ?? []).map(u => [u.id, u.email ?? '']));
    const contas = (paineis ?? [])
      .filter(p => {
        const role = rolePor.get(p.user_id) ?? 'emissor';
        return gestor.isAdmin || role === 'emissor';
      })
      .map(p => ({
        id: p.user_id,
        email: emailPor.get(p.user_id) ?? '',
        role: rolePor.get(p.user_id) ?? 'emissor',
        propria: p.user_id === context.userId,
        painel: p,
      }));
    return {
      unidade: { ...gestor.unidade, siglaCompleta: siglaUnidade(gestor.unidade.id, gestor.unidades) },
      subunidades: gestor.subunidades,
      podeCriar: gestor.podeCriar,
      tramitacaoEscopo: gestor.tramitacaoEscopo,
      contas,
    };
  });

export const criarContaUnidade = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      email: z.string().trim().min(1).max(320),
      password: z.string().min(8).max(128),
      tipo_painel: z.enum(['individual', 'setor']).default('individual'),
      nome: z.string().trim().max(200).default(''),
      funcao: z.string().trim().max(200).default(''),
      setor: z.string().trim().max(200).default(''),
      responsavel: z.string().trim().max(200).default(''),
      unidade_id: z.string().uuid(),
      tramitacao_escopo: z.enum(['unidade', 'todos']).default('unidade'),
    })
      .refine(v => (v.tipo_painel === 'setor' ? v.setor.length > 2 : Boolean(v.nome && v.funcao)), 'Informe nome e função.')
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const gestor = await exigirGestorUnidade(context);
    if (!gestor.podeCriar) throw new Error('Sua conta não tem permissão para criar usuários na unidade.');
    if (!gestor.escopoIds.has(data.unidade_id)) throw new Error('A unidade escolhida não pertence à sua gestão.');
    const escopoFinal = gestor.tramitacaoEscopo === 'unidade' ? 'unidade' : data.tramitacao_escopo;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: user, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
    });
    if (createError || !user.user) {
      const msg = createError?.message ?? '';
      if (msg.toLowerCase().includes('weak') || msg.toLowerCase().includes('pwned') || msg.toLowerCase().includes('leaked') || msg.toLowerCase().includes('known')) {
        const { mensagemSenha } = await import('./profile.functions');
        throw new Error(mensagemSenha(msg));
      }
      throw new Error(createError?.code === 'email_address_invalid' ? 'Informe um endereço de e-mail válido.' : 'Não foi possível criar o acesso. O endereço pode já estar cadastrado.');
    }
    const { error: roleError } = await supabaseAdmin.from('user_roles').insert({ user_id: user.user.id, role: 'emissor' });
    const { error: painelError } = await supabaseAdmin.from('paineis').insert({
      user_id: user.user.id,
      nome: data.tipo_painel === 'setor' ? data.setor : data.nome,
      funcao: data.tipo_painel === 'setor' ? 'Setor' : data.funcao,
      tipo_painel: data.tipo_painel,
      setor: data.setor,
      responsavel: data.responsavel,
      unidade_id: data.unidade_id,
      admin_unidade: false,
      pode_criar_usuarios_unidade: false,
      tramitacao_escopo: escopoFinal,
    });
    if (roleError || painelError) {
      await supabaseAdmin.auth.admin.deleteUser(user.user.id);
      throw new Error('Não foi possível vincular o usuário à unidade.');
    }
    return { ok: true };
  });

export const atualizarContaUnidade = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      tipo_painel: z.enum(['individual', 'setor']),
      setor: z.string().trim().max(200),
      responsavel: z.string().trim().max(200),
      nome: z.string().trim().max(200),
      funcao: z.string().trim().max(200),
      pode_emitir: z.boolean(),
      pode_assinar: z.boolean(),
      pode_comentar: z.boolean(),
      ativo: z.boolean(),
      unidade_id: z.string().uuid(),
      tramitacao_escopo: z.enum(['unidade', 'todos']),
    })
      .refine(v => v.tipo_painel !== 'setor' || v.setor.length > 2, 'Informe o setor.')
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const gestor = await exigirGestorUnidade(context);
    if (!gestor.escopoIds.has(data.unidade_id)) throw new Error('A unidade escolhida não pertence à sua gestão.');
    if (data.id === context.userId && (!data.ativo || !data.pode_emitir)) {
      throw new Error('Sua própria conta não pode perder emissão nem ser desativada.');
    }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [{ data: alvo }, { data: roleRow }] = await Promise.all([
      supabaseAdmin.from('paineis').select('unidade_id,pode_assinar').eq('user_id', data.id).maybeSingle(),
      supabaseAdmin.from('user_roles').select('role').eq('user_id', data.id).maybeSingle(),
    ]);
    if (!alvo?.unidade_id || !gestor.escopoIds.has(alvo.unidade_id)) {
      throw new Error('Esta conta não pertence à sua unidade.');
    }
    if (alteraPropriaAssinatura({ alvoId: data.id, autorId: context.userId, autorAdmin: gestor.isAdmin, atual: Boolean(alvo.pode_assinar), novo: data.pode_assinar })) {
      throw new Error('A permissão de assinatura da sua própria conta só pode ser alterada pelo administrador.');
    }
    if (!gestor.isAdmin && roleRow?.role !== 'emissor') {
      throw new Error('Apenas administradores globais podem alterar esta conta.');
    }
    const escopoFinal = gestor.tramitacaoEscopo === 'unidade' ? 'unidade' : data.tramitacao_escopo;
    const { error } = await supabaseAdmin.from('paineis').update({
      tipo_painel: data.tipo_painel,
      setor: data.setor,
      responsavel: data.responsavel,
      nome: data.tipo_painel === 'setor' ? data.setor : (data.nome || 'Painel'),
      funcao: data.tipo_painel === 'setor' ? 'Setor' : (data.funcao || 'Painel'),
      pode_emitir: data.pode_emitir,
      pode_assinar: data.pode_assinar,
      pode_comentar: data.pode_comentar,
      ativo: data.ativo,
      unidade_id: data.unidade_id,
      tramitacao_escopo: escopoFinal,
    }).eq('user_id', data.id);
    if (error) throw new Error('Não foi possível salvar as alterações da conta.');
    return { ok: true };
  });

export const alterarSenhaContaUnidade = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), password: z.string().min(8).max(128) }).parse(d))
  .handler(async ({ data, context }) => {
    const gestor = await exigirGestorUnidade(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [{ data: alvo }, { data: roleRow }] = await Promise.all([
      supabaseAdmin.from('paineis').select('unidade_id').eq('user_id', data.id).maybeSingle(),
      supabaseAdmin.from('user_roles').select('role').eq('user_id', data.id).maybeSingle(),
    ]);
    if (!alvo?.unidade_id || !gestor.escopoIds.has(alvo.unidade_id)) {
      throw new Error('Esta conta não pertence à sua unidade.');
    }
    if (!gestor.isAdmin && roleRow?.role !== 'emissor') {
      throw new Error('Apenas administradores globais podem alterar a senha desta conta.');
    }
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, { password: data.password });
    if (error) {
      const { mensagemSenha } = await import('./profile.functions');
      throw new Error(mensagemSenha(error.message));
    }
    return { ok: true };
  });