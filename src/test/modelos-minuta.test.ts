import { describe, expect, it } from 'vitest';
import { preencherModelo, renomearTag, chaveCampo, dataMinuta, normalizarConfig } from '@/lib/modelos-minuta';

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
it('preserva negrito, itálico e espaços no nome aplicado à folha', () => {
  const minuta = preencherModelo({ titulo: 'Termo', campos: [{ chave: 'nome', rotulo: 'Nome', tipo: 'texto' }], texto: '{{nome}}', configuracao: { espacamento: 1.15, alinhamento: 'left', assinaturas: [], textoFormatado: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '{{nome}}', marks: [{ type: 'bold' }, { type: 'italic' }] }] }] } } }, { nome: 'ASAFE PEREIRA DA SILVA FELIX' }, '2026-12-21');
  expect(minuta.conteudoFormatado?.content?.[0]?.content?.[0]).toEqual({ type: 'text', text: 'ASAFE PEREIRA DA SILVA FELIX', marks: [{ type: 'bold' }, { type: 'italic' }] });
});
it('mantém opções da data e compatibilidade dos modelos antigos', () => {
  expect(dataMinuta({ data: '2026-12-21', dataFormato: 'numerica' })).toBe('Boa Vista - 21/12/2026');
  expect(dataMinuta({ data: '2026-12-21' })).toContain('21 de dezembro de 2026');
  expect(normalizarConfig({ dataPosicao: 'final', dataNegrito: true, dataAlinhamento: 'center' })).toMatchObject({ dataPosicao: 'final', dataNegrito: true, dataAlinhamento: 'center' });
});
it('resolve tags divididas por formatação e respeita o alinhamento antigo', () => {
  const base = { titulo: 'Termo', campos: [{ chave: 'nome', rotulo: 'Nome', tipo: 'texto' as const }], texto: '{{nome}}', configuracao: { espacamento: 1.5, alinhamento: 'left' as const, assinaturas: [] } };
  const antigo = preencherModelo(base, { nome: 'Maria Silva' }, '2026-12-21');
  expect(antigo.conteudoFormatado?.content?.[0]?.attrs?.textAlign).toBe('left');
  expect(antigo.conteudoFormatado?.content?.[0]?.attrs?.lineSpacing).toBeCloseTo(1.65);
  const dividido = preencherModelo({ ...base, configuracao: { ...base.configuracao, textoFormatado: { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: 'center', lineSpacing: 2 }, content: [{ type: 'text', text: '{{' }, { type: 'text', text: 'nome', marks: [{ type: 'bold' }] }, { type: 'text', text: '}}' }] }] } } }, { nome: 'Maria Silva' }, '2026-12-21');
  expect(dividido.conteudoFormatado?.content?.[0]?.content).toEqual([{ type: 'text', text: 'Maria Silva', marks: [{ type: 'bold' }] }]);
  expect(dividido.conteudoFormatado?.content?.[0]?.attrs).toMatchObject({ textAlign: 'center', lineSpacing: 2 });
});
it('substitui variável em caixa alta sem perder espaços', () => {
  const minuta = preencherModelo({ titulo: 'Termo', campos: [{ chave: 'nome', rotulo: 'Nome', tipo: 'texto' }], texto: '{{NOME}}', configuracao: { espacamento: 1, alinhamento: 'left', assinaturas: [] } }, { nome: 'Maria Silva Felix' }, '2026-12-21');
  expect(minuta.conteudo).toBe('MARIA SILVA FELIX');
});
