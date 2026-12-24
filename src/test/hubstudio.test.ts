import { describe, expect, it } from 'vitest';
import { usaAcessoDoSeii } from '@/lib/hubstudio';
import { chaveIntegracaoConfere, gerarHashSenha, senhaConfere } from '@/lib/hubstudio.server';

describe('contas HUBSTUDIO', () => {
  it('aceita somente a senha cadastrada e nunca guarda a senha legível', async () => {
    const { hash, salt } = await gerarHashSenha('Senha-Hub-2026');
    expect(hash).not.toContain('Senha-Hub-2026');
    expect(await senhaConfere('Senha-Hub-2026', hash, salt)).toBe(true);
    expect(await senhaConfere('senha-hub-2026', hash, salt)).toBe(false);
  });

  it('recusa a integração sem a chave correta', async () => {
    const chave = 'chave-de-integracao-hubstudio-123456';
    expect(await chaveIntegracaoConfere(chave, chave)).toBe(true);
    expect(await chaveIntegracaoConfere('outra-chave-qualquer-000000000000000', chave)).toBe(false);
    expect(await chaveIntegracaoConfere(null, chave)).toBe(false);
    expect(await chaveIntegracaoConfere(chave, undefined)).toBe(false);
  });

  it('conta com acesso atribuído pelo SEII não tem senha própria que possa ser aceita', async () => {
    expect(usaAcessoDoSeii({ seii_user_id: 'fad9a646-4fb9-4684-affa-4f9f79ac3151' })).toBe(true);
    expect(usaAcessoDoSeii({ seii_user_id: null })).toBe(false);
    expect(await senhaConfere('', '', '')).toBe(false);
    expect(await senhaConfere('qualquer-senha', '', '')).toBe(false);
  });
});
