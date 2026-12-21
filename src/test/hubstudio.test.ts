import { describe, expect, it } from 'vitest';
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
});
