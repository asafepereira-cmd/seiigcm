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
  const { data, error } = await supabaseAdmin.from('contas_hubstudio').select('id,nome,funcao,atribuicao,email,ativo,created_at').order('nome').order('id');
  if (error) throw new Error('Não foi possível listar as contas HUBSTUDIO.');
  return data ?? [];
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
