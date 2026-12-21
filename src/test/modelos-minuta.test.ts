import { describe, expect, it } from 'vitest';
import { preencherModelo, renomearTag, chaveCampo } from '@/lib/modelos-minuta';

describe('modelos do Gestão SEII', () => {
  it('aplica respostas no texto e nas assinaturas sem levar número ao título', () => {
    const minuta = preencherModelo({ titulo: 'Termo de voluntariado', campos: [{ chave: 'nome', rotulo: 'Nome', tipo: 'texto' }], texto: 'Eu, {{nome}}, participarei.', configuracao: { espacamento: 1.5, alinhamento: 'justify', assinaturas: [{ nome: '{{nome}}', funcao: 'Voluntário' }] } }, { nome: 'Maria Silva' }, '2026-12-21');
    expect(minuta.titulo).toBe('TERMO DE VOLUNTARIADO');
    expect(minuta.somenteTitulo).toBe(true);
    expect(minuta.conteudo).toContain('Eu, Maria Silva, participarei.');
    expect(minuta.conteudo).toContain('MARIA SILVA\nVoluntário');
    expect(minuta.espacamento).toBe(1.5);
  });
  it('renomeia apenas a variável correspondente', () => {
    expect(renomearTag('{{nome}} {{nome_empresa}}', 'nome', 'pessoa')).toBe('{{pessoa}} {{nome_empresa}}');
    expect(chaveCampo('Nome', ['nome'])).toBe('nome_2');
  });
});