import { describe, it, expect } from 'vitest';
import { modeloGravacao, identificacaoDocumento, numeroValido, usaIdentificacaoLivre, textoIdentificacao, identificacaoDestinatario } from '@/lib/documento';

describe('numeração e documentos internos', () => {
  it('aceita a numeração manual 008', () => {
    const doc = modeloGravacao(8);
    expect(doc.numero).toBe(8);
    expect(numeroValido(8)).toBe(true);
    expect(numeroValido(0)).toBe(false);
    expect(numeroValido(2.5)).toBe(false);
  });
  it('novos documentos começam com campos solicitados vazios', () => {
    const doc = modeloGravacao(8);
    expect(doc.para).toBe('');
    expect(doc.assunto).toBe('');
    expect(doc.sigla).toBe('CEMXXXIII/GCM/CCM');
    expect(doc.vocativo).toBe('');
    expect(doc.corpo).toBe('');
  });
  it('preserva número, ano e unidade também dentro de processos', () => {
    const doc = { ...modeloGravacao(8), ano: 2026, sigla: 'CEMXXXIII/GCM/CCM', processo: { numero: 2, ano: 2026, tema: 'evento baile de máscaras' } };
    expect(identificacaoDocumento(doc)).toBe('OFÍCIO 008/2026/CEMXXXIII/GCM/CCM');
  });
  it.each(['Ofício', 'Memorando', 'Despacho', 'Circular', 'Notificação', 'Ordem de Serviço', 'Requerimento', 'Declaração', 'Certidão', 'Relatório', 'Ata'])('permite identificação livre em %s', tipo => {
    expect(usaIdentificacaoLivre(tipo)).toBe(true);
  });
  it('não altera identificação de termos e contratos', () => {
    expect(usaIdentificacaoLivre('Termo')).toBe(false);
    expect(usaIdentificacaoLivre('Contrato')).toBe(false);
  });
  it('identificação vazia não restaura o destinatário antigo', () => {
    expect(textoIdentificacao({ ...modeloGravacao(1), para: 'Antigo destinatário', identificacao: '' })).toBe('');
    expect(textoIdentificacao(modeloGravacao(1))).toBe('');
  });
  it('usa nome completo em caixa alta e a função institucional do destinatário', () => {
    expect(identificacaoDestinatario('CAP QEO PM Adriana Rosado Maia Oliveira Domingues', 'Gestora Administrativa do CEMXXXIII')).toBe('À(ao)\nCAP QEO PM ADRIANA ROSADO MAIA OLIVEIRA DOMINGUES\nGestora Administrativa do CEMXXXIII');
  });
  it.each(['Gestão Pedagógica', 'GESTÃO PEDAGÓGICA', 'Gestora Pedagógica do CEM XXXIII'])('usa À para %s', destino => {
    expect(identificacaoDestinatario(destino)).toBe(`À\n${destino.toLocaleUpperCase('pt-BR')}`);
    expect(textoIdentificacao({ ...modeloGravacao(1), para: destino })).toBe(`À\n\n${destino}`);
  });
  it('reconhece a função pedagógica sem alterar o nome', () => {
    expect(identificacaoDestinatario('Nubia Paulo da Costa Andrade', 'Gestora Pedagógica')).toBe('À\nNUBIA PAULO DA COSTA ANDRADE\nGestora Pedagógica');
  });
  it('preserva o destinatário explicitamente editado ou já salvo', () => {
    expect(textoIdentificacao({ ...modeloGravacao(1), para: 'Gestão Pedagógica', identificacao: 'À Senhora\nNUBIA' })).toBe('À Senhora\nNUBIA');
  });
});