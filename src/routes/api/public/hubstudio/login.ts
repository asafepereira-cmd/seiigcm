import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { chaveIntegracaoConfere, senhaConfere } from '@/lib/hubstudio.server';

const entrada = z.object({ email: z.string().trim().toLowerCase().email().max(255), password: z.string().min(1).max(128) });
const semCache = { 'Cache-Control': 'no-store' };

// Chamado somente pelo servidor do Hub Studio, com a chave HUBSTUDIO_INTEGRATION_KEY
// no cabeçalho x-hubstudio-key. Confere e-mail e senha e devolve o perfil da conta.
export const Route = createFileRoute('/api/public/hubstudio/login')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const esperada = process.env['HUBSTUDIO_INTEGRATION_KEY'];
        if (!esperada) return Response.json({ ok: false, erro: 'integracao_nao_configurada' }, { status: 503, headers: semCache });
        if (!(await chaveIntegracaoConfere(request.headers.get('x-hubstudio-key'), esperada))) {
          return Response.json({ ok: false, erro: 'nao_autorizado' }, { status: 401, headers: semCache });
        }
        const lido = entrada.safeParse(await request.json().catch(() => null));
        if (!lido.success) return Response.json({ ok: false, erro: 'dados_invalidos' }, { status: 400, headers: semCache });
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { data: conta } = await supabaseAdmin.from('contas_hubstudio')
          .select('id,nome,funcao,atribuicao,email,ativo,senha_hash,senha_salt').eq('email', lido.data.email).maybeSingle();
        const confere = conta ? await senhaConfere(lido.data.password, conta.senha_hash, conta.senha_salt) : false;
        if (!conta || !confere || !conta.ativo) return Response.json({ ok: false, erro: 'credenciais_invalidas' }, { status: 401, headers: semCache });
        return Response.json({
          ok: true,
          conta: { id: conta.id, nome: conta.nome, funcao: conta.funcao, atribuicao: conta.atribuicao, email: conta.email, pode_noticias: conta.atribuicao === 'solicitacoes_noticias' },
        }, { headers: semCache });
      },
    },
  },
});
