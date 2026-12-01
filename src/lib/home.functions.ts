import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { solicitacoesDoUsuario } from './painel';
import { primeiroNomeOuSetor } from './home';
import { siglaUnidade, type Unidade } from './unidades';

export type PendenciaHome = {
  solicitacaoId: string;
  documentoId: string;
  tipo: string;
  numero: number;
  ano: number;
  assunto: string;
  finalidade: string;
  prioridade: string;
  prazo: string | null;
};

export const getHomeResumo = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [userRes, rolesRes, painelRes, unidadesRes, docsCountRes, procsCountRes, reqsRes] = await Promise.all([
      context.supabase.auth.getUser(),
      context.supabase.from('user_roles').select('role'),
      context.supabase
        .from('paineis')
        .select('nome,funcao,tipo_painel,setor,unidade_id,admin_unidade,pode_criar_usuarios_unidade,tramitacao_escopo')
        .eq('user_id', context.userId)
        .maybeSingle(),
      context.supabase
        .from('unidades')
        .select('id,nome,sigla,pai_id,ativa,pode_emitir,pode_receber')
        .limit(500),
      context.supabase.from('documentos').select('id', { count: 'exact', head: true }),
      context.supabase.from('processos').select('id', { count: 'exact', head: true }),
      context.supabase
        .from('solicitacoes_assinatura')
        .select('id,documento_id,gestora,finalidade,assinado_em,versao,created_at')
        .is('assinado_em', null)
        .order('created_at', { ascending: false }),
    ]);

    const roles = (rolesRes.data ?? []).map(r => r.role as string);
    const admin = roles.includes('admin');
    const painel = painelRes.data;
    const unidades = (unidadesRes.data ?? []) as Unidade[];
    const unidade = painel?.unidade_id ? unidades.find(u => u.id === painel.unidade_id) ?? null : null;
    const nomeBase =
      painel?.nome ||
      String(userRes.data.user?.user_metadata['display_name'] || (admin ? 'Asafe Pereira' : ''));

    const minhas = solicitacoesDoUsuario(reqsRes.data ?? [], roles, context.userId);
    const docIds = Array.from(new Set(minhas.map(r => r.documento_id)));
    const pendencias: PendenciaHome[] = [];

    if (docIds.length > 0) {
      const { data: docsPendentes } = await context.supabase
        .from('documentos')
        .select('id,tipo,numero,ano,assunto,prioridade,prazo,versao')
        .in('id', docIds);
      const docPorId = new Map((docsPendentes ?? []).map(d => [d.id, d]));
      for (const req of minhas) {
        const doc = docPorId.get(req.documento_id);
        if (!doc || doc.versao !== req.versao) continue;
        if (pendencias.some(item => item.solicitacaoId === req.id)) continue;
        pendencias.push({
          solicitacaoId: req.id,
          documentoId: doc.id,
          tipo: doc.tipo,
          numero: doc.numero,
          ano: doc.ano,
          assunto: doc.assunto,
          finalidade: req.finalidade,
          prioridade: doc.prioridade,
          prazo: doc.prazo,
        });
      }
    }

    pendencias.sort((a, b) => {
      if (a.prioridade === 'alta' && b.prioridade !== 'alta') return -1;
      if (b.prioridade === 'alta' && a.prioridade !== 'alta') return 1;
      if (a.prazo && b.prazo) return a.prazo.localeCompare(b.prazo);
      if (a.prazo) return -1;
      if (b.prazo) return 1;
      return b.ano - a.ano || b.numero - a.numero;
    });

    return {
      nome: primeiroNomeOuSetor(nomeBase, painel?.tipo_painel, painel?.setor),
      funcao: admin ? 'Coordenador de Comunicação e Mídia' : (painel?.funcao ?? ''),
      admin,
      adminUnidade: Boolean(painel?.admin_unidade && painel?.unidade_id),
      unidadeSigla: unidade?.sigla ?? null,
      unidadeSiglaCompleta: unidade ? siglaUnidade(unidade.id, unidades) : null,
      unidadeNome: unidade?.nome ?? null,
      ultimoAcesso: userRes.data.user?.last_sign_in_at ?? null,
      contadores: {
        documentos: docsCountRes.count ?? 0,
        processos: procsCountRes.count ?? 0,
        pendencias: pendencias.length,
      },
      pendencias,
    };
  });