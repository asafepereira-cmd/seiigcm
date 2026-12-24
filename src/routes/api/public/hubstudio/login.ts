import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { chaveIntegracaoConfere, conferirAcessoSeii, senhaConfere } from '@/lib/hubstudio.server';
import { usaAcessoDoSeii } from '@/lib/hubstudio';

const entrada = z.object({ email: z.string().trim().toLowerCase().email().max(255), password: z.string().min(1).max(128) });
const semCache = { 'Cache-Control': 'no-store' };

// Chamado somente pelo servidor do Hub Studio, com a chave HUBSTUDIO_INTEGRATION_KEY
// no cabeçalho x-hubstudio-key. Confere e-mail e senha e devolve o perfil da conta.
export const Route = createFileRoute('/api/public/hubstudio/login')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const esperada = process.env['HUBSTUDIO_INTEGRATION_KEY'];
        if (!esperada) return Response.json({ ok: false, erro: 'integracao_nao_configurada' }, { status: 401, headers: semCache });
        if (!(await chaveIntegracaoConfere(request.headers.get('x-hubstudio-key'), esperada))) {
          return Response.json({ ok: false, erro: 'nao_autorizado' }, { status: 401, headers: semCache });
        }
        const lido = entrada.safeParse(await request.json().catch(() => null));
        if (!lido.success) return Response.json({ ok: false, erro: 'dados_invalidos' }, { status: 400, headers: semCache });
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const recusa = () => Response.json({ ok: false, erro: 'credenciais_invalidas' }, { status: 401, headers: semCache });
        const campos = 'id,nome,funcao,atribuicao,email,ativo,senha_hash,senha_salt,seii_user_id';
        const { data: propria } = await supabaseAdmin.from('contas_hubstudio').select(campos).eq('email', lido.data.email).is('seii_user_id', null).maybeSingle();
        let conta = propria;
        if (conta) {
          if (!(await senhaConfere(lido.data.password, conta.senha_hash, conta.senha_salt))) return recusa();
        } else {
          // Conta ligada ao SEII: vale o e-mail e a senha atuais do SEII, e a conta do SEII precisa estar ativa.
          const seiiId = await conferirAcessoSeii(lido.data.email, lido.data.password);
          if (!seiiId) return recusa();
          const [{ data: ligada }, { data: painel }] = await Promise.all([
            supabaseAdmin.from('contas_hubstudio').select(campos).eq('seii_user_id', seiiId).maybeSingle(),
            supabaseAdmin.from('paineis').select('ativo').eq('user_id', seiiId).maybeSingle(),
          ]);
          if (!ligada || !usaAcessoDoSeii(ligada) || painel?.ativo === false) return recusa();
          conta = { ...ligada, email: lido.data.email };
        }
        if (!conta.ativo) return recusa();
        return Response.json({
          ok: true,
          conta: { id: conta.id, nome: conta.nome, funcao: conta.funcao, atribuicao: conta.atribuicao, email: conta.email, pode_noticias: conta.atribuicao === 'solicitacoes_noticias' },
        }, { headers: semCache });
      },
    },
  },
});
