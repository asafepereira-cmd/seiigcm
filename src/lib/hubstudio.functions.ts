import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { gerarHashSenha } from './hubstudio.server';

async function exigirAdmin(context: { supabase: any; userId: string }) {
  const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (error || !admin) throw new Error('Acesso restrito.');
}

export const listarContasHubstudio = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await exigirAdmin(context);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.from('contas_hubstudio').select('id,nome,funcao,atribuicao,email,ativo,created_at,seii_user_id').order('nome').order('id');
  if (error) throw new Error('Não foi possível listar as contas HUBSTUDIO.');
  return (data ?? []).map(({ seii_user_id, ...c }) => ({ ...c, acesso_seii: Boolean(seii_user_id) }));
});

export const criarContaHubstudio = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    nome: z.string().trim().min(3, 'Informe o nome completo.').max(200),
    funcao: z.string().trim().min(2, 'Informe a função.').max(200),
    atribuicao: z.enum(['solicitacoes', 'solicitacoes_noticias']),
    email: z.string().trim().toLowerCase().email('Informe um e-mail institucional válido.').max(255),
    password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(128),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { hash, salt } = await gerarHashSenha(data.password);
    const { error } = await supabaseAdmin.from('contas_hubstudio').insert({
      nome: data.nome, funcao: data.funcao, atribuicao: data.atribuicao, email: data.email,
      senha_hash: hash, senha_salt: salt, criado_por: context.userId,
    });
    if (error) throw new Error(error.code === '23505' ? 'Já existe uma conta HUBSTUDIO com este e-mail.' : 'Não foi possível criar a conta HUBSTUDIO.');
    return { ok: true };
  });

export const definirContaHubstudioAtiva = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), ativo: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('contas_hubstudio').update({ ativo: data.ativo, updated_at: new Date().toISOString() }).eq('id', data.id);
    if (error) throw new Error('Não foi possível atualizar a conta HUBSTUDIO.');
    return { ok: true };
  });

const LIGADA = 'Esta conta usa o e-mail e a senha do SEII. Altere pelo painel de contas do SEII.';

async function contaPropria(id: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: conta } = await supabaseAdmin.from('contas_hubstudio').select('id,nome,funcao,email,seii_user_id').eq('id', id).maybeSingle();
  if (!conta) throw new Error('Conta HUBSTUDIO não encontrada.');
  return { conta, supabaseAdmin };
}

export const alterarEmailHubstudio = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(255) }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { conta, supabaseAdmin } = await contaPropria(data.id);
    if (conta.seii_user_id) throw new Error(LIGADA);
    const { error } = await supabaseAdmin.from('contas_hubstudio').update({ email: data.email, updated_at: new Date().toISOString() }).eq('id', data.id);
    if (error) throw new Error(error.code === '23505' ? 'Já existe uma conta HUBSTUDIO com este e-mail.' : 'Não foi possível alterar o e-mail.');
    return { ok: true };
  });

export const alterarSenhaHubstudio = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(128) }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { conta, supabaseAdmin } = await contaPropria(data.id);
    if (conta.seii_user_id) throw new Error(LIGADA);
    const { hash, salt } = await gerarHashSenha(data.password);
    const { error } = await supabaseAdmin.from('contas_hubstudio').update({ senha_hash: hash, senha_salt: salt, updated_at: new Date().toISOString() }).eq('id', data.id);
    if (error) throw new Error('Não foi possível alterar a senha.');
    return { ok: true };
  });

export const excluirContaHubstudio = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), motivo: z.string().trim().min(3).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { conta, supabaseAdmin } = await contaPropria(data.id);
    const { error: erroHistorico } = await supabaseAdmin.from('historico_institucional').insert({
      entidade: 'conta', entidade_id: conta.id, unidade_id: null, evento: 'Exclusão', nome: `${conta.nome} (Hub Studio)`, autor_id: context.userId,
      detalhes: { motivo: data.motivo, email: conta.email, funcao: conta.funcao, sistema: 'Hub Studio' },
    });
    if (erroHistorico) throw new Error('Não foi possível registrar o motivo no histórico.');
    const { error } = await supabaseAdmin.from('contas_hubstudio').delete().eq('id', data.id);
    if (error) throw new Error('Não foi possível excluir a conta HUBSTUDIO.');
    return { ok: true };
  });

/** Liga uma conta do SEII ao Hub Studio: o mesmo e-mail e a mesma senha passam a valer lá. */
export const atribuirAcessoHub = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), atribuicao: z.enum(['solicitacoes', 'solicitacoes_noticias']) }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [{ data: painel }, { data: usuario }] = await Promise.all([
      supabaseAdmin.from('paineis').select('nome,funcao').eq('user_id', data.id).maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(data.id),
    ]);
    const email = usuario.user?.email?.toLowerCase();
    if (!email) throw new Error('Conta do SEII não encontrada.');
    const campos = {
      nome: painel?.nome || email, funcao: painel?.funcao || 'Painel', atribuicao: data.atribuicao, email,
      senha_hash: '', senha_salt: '', seii_user_id: data.id, ativo: true, updated_at: new Date().toISOString(),
    };
    const { data: existente } = await supabaseAdmin.from('contas_hubstudio').select('id').or(`seii_user_id.eq.${data.id},email.eq.${email}`).limit(1).maybeSingle();
    const { error } = existente
      ? await supabaseAdmin.from('contas_hubstudio').update(campos).eq('id', existente.id)
      : await supabaseAdmin.from('contas_hubstudio').insert({ ...campos, criado_por: context.userId });
    if (error) throw new Error('Não foi possível atribuir o acesso ao HUB.');
    return { ok: true };
  });
