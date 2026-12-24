import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { caminhoDoIntegrante } from './seguranca';
import { descendentesUnidade, type Unidade } from './unidades';

const idSchema = z.object({ id: z.string().uuid() });
const dadosIntegrante = z.object({
  id: z.string().uuid().optional(),
  nome: z.string().trim().min(3).max(200),
  cpf: z.string().trim().max(30),
  rg: z.string().trim().max(30),
  data_nascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  telefone: z.string().trim().max(40),
  email: z.string().trim().max(200),
  endereco: z.string().trim().max(500),
  vinculo: z.string().trim().min(2).max(100),
  funcao: z.string().trim().max(200),
  unidade: z.string().trim().min(2).max(200),
  unidade_id: z.string().uuid().nullable().default(null),
  data_ingresso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  situacao: z.enum(['Ativo', 'Afastado', 'Desligado']),
  observacoes: z.string().max(10000),
  dados_extras: z.array(z.object({ rotulo: z.string().trim().max(100), valor: z.string().max(2000) })).max(30),
});

type AuthContext = { supabase: any; userId: string };
async function acessoGestao(context: AuthContext) {
  const [{ data: admin }, { data: vinculos }, { data: painel }] = await Promise.all([
    context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
    context.supabase.from('usuario_unidades').select('unidade_id').eq('user_id', context.userId).eq('admin_unidade', true),
    context.supabase.from('paineis').select('unidade_id,admin_unidade,ativo').eq('user_id', context.userId).maybeSingle(),
  ]);
  const geridas = new Set<string>(((vinculos ?? []) as { unidade_id: string }[]).map(v => v.unidade_id));
  if (painel?.admin_unidade && painel.unidade_id) geridas.add(painel.unidade_id);
  if (painel?.ativo === false) geridas.clear();
  return { admin: Boolean(admin), geridas };
}

/** Member records are open to the administrator and to administrators of a unit; RLS narrows each read and write to their units. */
async function exigirGestao(context: AuthContext) {
  const acesso = await acessoGestao(context);
  if (!acesso.admin && !acesso.geridas.size) throw new Error('Acesso restrito ao administrador e aos administradores de unidade.');
  return acesso;
}

export const consultarAcessoGestao = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const acesso = await acessoGestao(context);
  return { admin: acesso.admin, gestorUnidade: acesso.geridas.size > 0 };
});

export type PessoaConta = { id: string; nome: string; funcao: string; unidade_id: string | null };

export const listarPessoas = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const acesso = await exigirGestao(context);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const [integrantes, contas, unidades] = await Promise.all([
    context.supabase.from('integrantes').select('id,nome,cpf,vinculo,funcao,unidade,unidade_id,data_ingresso,situacao,created_at').order('nome').limit(500),
    supabaseAdmin.from('paineis').select('user_id,nome,funcao,unidade_id').eq('tipo_painel', 'individual').is('encerrado_em', null).order('nome').limit(500),
    supabaseAdmin.from('unidades').select('id,nome,sigla,pai_id,ativa,pode_emitir,pode_receber').limit(500),
  ]);
  if (integrantes.error || contas.error || unidades.error) throw new Error('Não foi possível consultar os cadastros.');
  const escopo = new Set<string>();
  for (const id of acesso.geridas) { escopo.add(id); descendentesUnidade(id, (unidades.data ?? []) as Unidade[]).forEach(d => escopo.add(d)); }
  const listaContas: PessoaConta[] = (contas.data ?? [])
    .filter(c => acesso.admin || (c.unidade_id !== null && escopo.has(c.unidade_id)))
    .map(c => ({ id: c.user_id, nome: c.nome, funcao: c.funcao, unidade_id: c.unidade_id }));
  return { admin: acesso.admin, integrantes: integrantes.data as any[], contas: listaContas };
});

export const excluirIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ id: z.string().uuid(), motivo: z.string().trim().min(3).max(300) }).parse(value))
  .handler(async ({ data, context }) => {
    await exigirGestao(context);
    const [{ data: integrante, error }, { data: anexos }] = await Promise.all([
      context.supabase.from('integrantes').select('id,nome,vinculo,funcao,unidade_id').eq('id', data.id).single(),
      context.supabase.from('integrante_anexos').select('caminho,integrante_id').eq('integrante_id', data.id).limit(1000),
    ]);
    if (error || !integrante) throw new Error('Cadastro não encontrado.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error: erroHistorico } = await supabaseAdmin.from('historico_institucional').insert({
      entidade: 'integrante', entidade_id: integrante.id, unidade_id: integrante.unidade_id ?? null, evento: 'Exclusão',
      nome: integrante.nome, autor_id: context.userId, detalhes: { motivo: data.motivo, vinculo: integrante.vinculo, funcao: integrante.funcao },
    });
    if (erroHistorico) throw new Error('Não foi possível registrar o motivo no histórico.');
    const caminhos = ((anexos ?? []) as { caminho: string; integrante_id: string }[]).filter(a => caminhoDoIntegrante(a.caminho, a.integrante_id)).map(a => a.caminho);
    if (caminhos.length) await supabaseAdmin.storage.from('integrantes-documentos').remove(caminhos);
    for (const tabela of ['integrante_anexos', 'integrante_ocorrencias', 'minutas_fisicas'] as const) {
      const { error: erroFilho } = await supabaseAdmin.from(tabela).delete().eq('integrante_id', data.id);
      if (erroFilho) throw new Error('Não foi possível excluir os registros do cadastro.');
    }
    const { error: erroExclusao } = await context.supabase.from('integrantes').delete().eq('id', data.id);
    if (erroExclusao) throw new Error('Não foi possível excluir o cadastro.');
    return { ok: true };
  });

export const salvarIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => dadosIntegrante.parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    const { id, ...campos } = data;
    if (id) {
      const { data: atualizado, error } = await context.supabase.from('integrantes').update({ ...campos, updated_at: new Date().toISOString() }).eq('id', id).select().single();
      if (error || !atualizado) throw new Error('Não foi possível atualizar o integrante.');
      return atualizado;
    }
    const { data: criado, error } = await context.supabase.from('integrantes').insert({ ...campos, criado_por: context.userId }).select().single();
    if (error || !criado) throw new Error('Não foi possível cadastrar o integrante.');
    return criado;
  });

export const obterIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => idSchema.parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    const [integrante, anexos, ocorrencias, minutas] = await Promise.all([
      context.supabase.from('integrantes').select('*').eq('id', data.id).single(),
      context.supabase.from('integrante_anexos').select('*').eq('integrante_id', data.id).order('created_at', { ascending: false }).limit(100),
      context.supabase.from('integrante_ocorrencias').select('*').eq('integrante_id', data.id).order('ocorrido_em', { ascending: false }).limit(100),
      context.supabase.from('minutas_fisicas').select('id,tipo,titulo,conteudo,dados,created_at').eq('integrante_id', data.id).order('created_at', { ascending: false }).limit(100),
    ]);
    if (integrante.error || !integrante.data) throw new Error('Integrante não encontrado.');
    if (anexos.error || ocorrencias.error || minutas.error) throw new Error('Não foi possível abrir o dossiê completo.');
    return { integrante: integrante.data, anexos: anexos.data, ocorrencias: ocorrencias.data, minutas: minutas.data };
  });

export const prepararAnexoIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    integranteId: z.string().uuid(), nome: z.string().trim().min(1).max(200),
    mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']), tamanho: z.number().int().positive().max(10 * 1024 * 1024),
  }).parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    const { data: integrante } = await context.supabase.from('integrantes').select('id').eq('id', data.integranteId).single();
    if (!integrante) throw new Error('Integrante não encontrado.');
    const extensao = data.mimeType === 'application/pdf' ? 'pdf' : data.mimeType === 'image/png' ? 'png' : 'jpg';
    const path = `${data.integranteId}/${crypto.randomUUID()}.${extensao}`;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: upload, error } = await supabaseAdmin.storage.from('integrantes-documentos').createSignedUploadUrl(path);
    if (error || !upload) throw new Error('Não foi possível preparar o envio.');
    return { path, token: upload.token, nome: data.nome };
  });

export const registrarAnexoIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    integranteId: z.string().uuid(), nome: z.string().trim().min(1).max(200), path: z.string().max(500),
    mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']), tamanho: z.number().int().positive().max(10 * 1024 * 1024),
  }).parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    if (!caminhoDoIntegrante(data.path, data.integranteId)) throw new Error('Arquivo inválido.');
    const extensao = data.mimeType === 'application/pdf' ? 'pdf' : data.mimeType === 'image/png' ? 'png' : 'jpg';
    if (!data.path.toLowerCase().endsWith(`.${extensao}`)) throw new Error('O tipo do arquivo não confere.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: objetos, error: erroObjeto } = await supabaseAdmin.storage.from('integrantes-documentos').list(data.integranteId, { limit: 1000, search: data.path.split('/')[1]?.split('.')[0] ?? '' });
    if (erroObjeto || !objetos?.some(o => `${data.integranteId}/${o.name}` === data.path)) throw new Error('Arquivo não encontrado. Tente enviar novamente.');
    const { error } = await context.supabase.from('integrante_anexos').insert({ integrante_id: data.integranteId, nome: data.nome, caminho: data.path, mime_type: data.mimeType, tamanho: data.tamanho, criado_por: context.userId });
    if (error) throw new Error('Não foi possível registrar o documento.');
    return { ok: true };
  });

export const baixarAnexoIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => idSchema.parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    const { data: anexo, error } = await context.supabase.from('integrante_anexos').select('caminho,mime_type,integrante_id').eq('id', data.id).single();
    if (error || !anexo || !caminhoDoIntegrante(anexo.caminho, anexo.integrante_id)) throw new Error('Documento não encontrado.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: arquivo, error: erroArquivo } = await supabaseAdmin.storage.from('integrantes-documentos').download(anexo.caminho);
    if (erroArquivo || !arquivo) throw new Error('Não foi possível abrir o documento.');
    const { arquivoComoDataUrl } = await import('./arquivo-base64.server');
    return { url: await arquivoComoDataUrl(arquivo, anexo.mime_type || 'application/pdf') };
  });

export const excluirAnexoIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => idSchema.parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    const { data: anexo, error } = await context.supabase.from('integrante_anexos').select('caminho,integrante_id').eq('id', data.id).single();
    if (error || !anexo || !caminhoDoIntegrante(anexo.caminho, anexo.integrante_id)) throw new Error('Documento não encontrado.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error: erroArquivo } = await supabaseAdmin.storage.from('integrantes-documentos').remove([anexo.caminho]);
    if (erroArquivo) throw new Error('Não foi possível excluir o arquivo.');
    const { error: erroRegistro } = await context.supabase.from('integrante_anexos').delete().eq('id', data.id);
    if (erroRegistro) throw new Error('O arquivo foi excluído, mas o registro precisa ser revisado.');
    return { ok: true };
  });

export const registrarOcorrenciaIntegrante = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    integranteId: z.string().uuid(), tipo: z.enum(['Advertência', 'Processo', 'Ocorrência']),
    titulo: z.string().trim().min(2).max(200), descricao: z.string().trim().min(2).max(10000),
    ocorridoEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    const { error } = await context.supabase.from('integrante_ocorrencias').insert({ integrante_id: data.integranteId, tipo: data.tipo, titulo: data.titulo, descricao: data.descricao, ocorrido_em: data.ocorridoEm, criado_por: context.userId });
    if (error) throw new Error('Não foi possível registrar a ocorrência.');
    return { ok: true };
  });

export const listarIntegrantes = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await exigirGestao(context);
  const { data, error } = await context.supabase.from('integrantes').select('id,nome,cpf,vinculo,funcao,unidade,unidade_id,data_ingresso,situacao,created_at').order('nome').limit(200);
  if (error) throw new Error('Não foi possível consultar os integrantes.');
  return data;
});

export const registrarMinutaFisica = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    integranteId: z.string().uuid(), tipo: z.enum(['integrante', 'credenciamento', 'voluntariado', 'outros']),
    titulo: z.string().trim().min(2).max(300), conteudo: z.string().trim().min(2).max(60000),
    dados: z.record(z.string(), z.unknown()),
  }).parse(value)).handler(async ({ data, context }) => {
    await exigirGestao(context);
    const { data: minuta, error } = await context.supabase.from('minutas_fisicas').insert({ integrante_id: data.integranteId, tipo: data.tipo, titulo: data.titulo, conteudo: data.conteudo, dados: data.dados as never, criado_por: context.userId }).select('id').single();
    if (error || !minuta) throw new Error('Não foi possível guardar a minuta no dossiê.');
    return minuta;
  });
