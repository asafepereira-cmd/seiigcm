import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { signatariosUltimaVersao, type SignatarioEditor } from './document-editor';
import { tramitacaoPermitidaEntreUnidades, unidadePermite, siglaUnidade, type TramitacaoEscopo, type Unidade } from './unidades';

export const unidadesDestinoDocumento = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: active, error: activeError } = await context.supabase.rpc('conta_ativa', { _uid: context.userId });
  if (activeError || !active) throw new Error('Conta indisponível.');
  const [{ data: panel, error: panelError }, { data: rows, error: unitsError }] = await Promise.all([
    context.supabase.from('paineis').select('unidade_id,tramitacao_escopo').eq('user_id', context.userId).maybeSingle(),
    context.supabase.from('unidades').select('id,nome,sigla,pai_id,ativa,pode_emitir,pode_receber').order('nome').limit(500),
  ]);
  if (panelError || unitsError) throw new Error('Não foi possível carregar as unidades de destino.');
  const units = (rows ?? []) as Unidade[];
  return units.filter(unit => unidadePermite(unit.id, units, 'receber') && tramitacaoPermitidaEntreUnidades(panel?.tramitacao_escopo === 'unidade' ? 'unidade' : 'todos', panel?.unidade_id, unit.id, units))
    .map(unit => ({ id: unit.id, nome: unit.nome, sigla: siglaUnidade(unit.id, units) }));
});

export const signatariosDocumento = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: document } = await context.supabase.from('documentos').select('criado_por').eq('id', data.id).single();
    if (!document || document.criado_por !== context.userId) throw new Error('Documento indisponível.');
    const { data: rows, error } = await context.supabase.from('solicitacoes_assinatura')
      .select('gestora,signatario_nome,signatario_funcao,versao,finalidade').eq('documento_id', data.id);
    if (error) throw new Error('Não foi possível recuperar os signatários.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: roles } = await supabaseAdmin.from('user_roles').select('user_id,role').in('role', ['pedagogica','administrativa']);
    const latest = signatariosUltimaVersao(rows ?? []);
    const selected: SignatarioEditor[] = [];
    for (const row of latest) {
      const external = row.gestora.startsWith('extra:');
      const id = row.gestora.startsWith('user:') ? row.gestora.slice(5) : external ? row.gestora : roles?.find(role => role.role === row.gestora)?.user_id;
      if (id && !selected.some(item => item.id === id)) selected.push({ id, nome: row.signatario_nome ?? (row.gestora === 'pedagogica' ? 'Gestora Pedagógica' : 'Gestora Administrativa'), funcao: row.signatario_funcao ?? '', externo: external });
    }
    return { selected, purpose: latest[0]?.finalidade === 'ciencia' ? 'ciencia' as const : 'deferimento' as const };
  });

export const destinatarios = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: active } = await context.supabase.rpc('conta_ativa', { _uid: context.userId });
  if (!active) throw new Error('Conta indisponível.');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const [{ data: panels }, { data: roles }, { data: units }] = await Promise.all([
    supabaseAdmin.from('paineis').select('user_id,nome,funcao,setor,tipo_painel,unidade_id,tramitacao_escopo').eq('ativo', true),
    supabaseAdmin.from('user_roles').select('user_id,role'),
    supabaseAdmin.from('unidades').select('id,nome,sigla,pai_id,ativa,pode_emitir,pode_receber').limit(500),
  ]);
  const meuPainel = (panels ?? []).find(p => p.user_id === context.userId);
  const escopo = (meuPainel?.tramitacao_escopo === 'unidade' ? 'unidade' : 'todos') as TramitacaoEscopo;
  const minhaUnidade = meuPainel?.unidade_id ?? null;
  const unidades = (units ?? []) as Unidade[];
  const painelPorId = new Map((panels ?? []).map(p => [p.user_id, p]));
  const result = (panels ?? []).map(p => ({ id: p.user_id, nome: p.tipo_painel === 'setor' ? p.setor : p.nome, unidade_id: p.unidade_id }));
  for (const r of roles ?? []) if (!result.some(p => p.id === r.user_id) && r.role !== 'emissor') result.push({ id: r.user_id, nome: r.role === 'admin' ? 'Administrador — Asafe Felix' : r.role === 'pedagogica' ? 'Gestora Pedagógica' : 'Gestora Administrativa', unidade_id: painelPorId.get(r.user_id)?.unidade_id ?? null });
  return result
    .filter(item => item.id === context.userId || tramitacaoPermitidaEntreUnidades(escopo, minhaUnidade, item.unidade_id, unidades))
    .map(({ id, nome, unidade_id }) => {
      const painel = painelPorId.get(id);
      const unidade = unidades.find(item => item.id === unidade_id);
      return { id, nome, nomeCompleto: painel?.nome ?? nome, funcao: painel?.funcao ?? '', unidade: unidade ? { id: unidade.id, nome: unidade.nome, sigla: unidade.sigla } : null };
    });
});

export const enviarSolicitacao = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ destino: z.string().uuid(), texto: z.string().trim().min(1).max(5000), nome: z.string().trim().min(3).max(200), funcao: z.string().trim().min(2).max(200), concordo: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: active } = await context.supabase.rpc('conta_ativa', { _uid: context.userId });
    if (!active) throw new Error('Conta indisponível.');
    const { data: permitido } = await context.supabase.rpc('tramitacao_permitida', { _remetente: context.userId, _destinatario: data.destino });
    if (permitido === false) throw new Error('Sua conta está autorizada a tramitar documentos apenas na unidade principal vinculada.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: role } = await supabaseAdmin.from('user_roles').select('role').eq('user_id', data.destino).limit(1).maybeSingle();
    const { data: panel } = await supabaseAdmin.from('paineis').select('nome,ativo').eq('user_id', data.destino).maybeSingle();
    if (!role || panel?.ativo === false) throw new Error('Destinatário indisponível.');
    const { error } = await supabaseAdmin.from('solicitacoes_internas').insert({ criado_por: context.userId, destinatario_id: data.destino, destinatario: panel?.nome ?? role.role, texto: data.texto, assinante_nome: data.nome, assinante_funcao: data.funcao });
    if (error) throw new Error('Não foi possível enviar a solicitação.');
    return { ok: true };
  });