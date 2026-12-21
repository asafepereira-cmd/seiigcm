import { plainToRich, type RichNode } from './rich-text';
import { dataExtenso } from './documento';
import type { MinutaFisica } from './minutas';

export const TIPOS_CAMPO_MODELO = ['texto', 'textoLongo', 'data', 'numero'] as const;
export type TipoCampoModelo = (typeof TIPOS_CAMPO_MODELO)[number];
export const ROTULOS_TIPO_CAMPO: Record<TipoCampoModelo, string> = { texto: 'Texto curto', textoLongo: 'Texto longo', data: 'Data', numero: 'Número' };

export type CampoModelo = { chave: string; rotulo: string; tipo: TipoCampoModelo };
export type AssinaturaModelo = { nome: string; funcao: string };
export type ConfigModelo = { espacamento: number; alinhamento: 'justify' | 'left'; assinaturas: AssinaturaModelo[]; textoFormatado?: RichNode | undefined; dataFormato?: 'extenso' | 'numerica' | undefined; dataAlinhamento?: 'left' | 'center' | 'right' | undefined; dataNegrito?: boolean | undefined; dataPosicao?: 'inicio' | 'final' | undefined };
export type ModeloMinuta = { id: string; numero: number; titulo: string; campos: CampoModelo[]; texto: string; configuracao: ConfigModelo };

export const ESPACAMENTOS_MODELO = [1, 1.15, 1.5, 2] as const;
const LACUNA = '________________________';
const TAG = /\{\{\s*([a-z0-9_]+)\s*\}\}/gi;

export function codigoModelo(numero: number) { return String(numero).padStart(3, '0'); }
export function nomeModelo(modelo: Pick<ModeloMinuta, 'numero' | 'titulo'>) { return `${codigoModelo(modelo.numero)} - ${modelo.titulo.trim().toUpperCase()}`; }
export function proximoNumeroModelo(modelos: Pick<ModeloMinuta, 'numero'>[]) { return modelos.reduce((maior, m) => Math.max(maior, m.numero), 0) + 1; }

/** Tag key for a form field: lowercase ASCII, unique among the other fields of the model. */
export function chaveCampo(rotulo: string, existentes: string[], indice = 0) {
  const base = rotulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || `campo_${indice + 1}`;
  let chave = base;
  for (let n = 2; existentes.includes(chave); n++) chave = `${base}_${n}`;
  return chave;
}

export function renomearTag(texto: string, antiga: string, nova: string) {
  return antiga === nova ? texto : texto.replace(TAG, (trecho, chave: string) => chave === antiga ? `{{${nova}}}` : trecho);
}

export function normalizarCampos(valor: unknown): CampoModelo[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap(item => {
    const campo = item as Partial<CampoModelo> | null;
    if (!campo || typeof campo.chave !== 'string' || typeof campo.rotulo !== 'string') return [];
    const tipo = TIPOS_CAMPO_MODELO.find(t => t === campo.tipo) ?? 'texto';
    return [{ chave: campo.chave, rotulo: campo.rotulo, tipo }];
  });
}

export function normalizarConfig(valor: unknown): ConfigModelo {
  const config = (valor && typeof valor === 'object' ? valor : {}) as Partial<ConfigModelo>;
  const espacamento = typeof config.espacamento === 'number' && config.espacamento >= 1 && config.espacamento <= 2.5 ? config.espacamento : 1.15;
  const assinaturas = Array.isArray(config.assinaturas) ? config.assinaturas.flatMap(a => a && typeof a.nome === 'string' ? [{ nome: a.nome, funcao: typeof a.funcao === 'string' ? a.funcao : '' }] : []) : [];
  return { espacamento, alinhamento: config.alinhamento === 'left' ? 'left' : 'justify', assinaturas, textoFormatado: config.textoFormatado, dataFormato: config.dataFormato === 'numerica' ? 'numerica' : 'extenso', dataAlinhamento: config.dataAlinhamento === 'left' || config.dataAlinhamento === 'center' ? config.dataAlinhamento : 'right', dataNegrito: Boolean(config.dataNegrito), dataPosicao: config.dataPosicao === 'final' ? 'final' : 'inicio' };
}

function valorCampo(campo: CampoModelo | undefined, bruto: string | undefined) {
  const valor = (bruto ?? '').trim();
  if (!valor) return LACUNA;
  if (campo?.tipo === 'data' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor.split('-').reverse().join('/');
  return valor;
}

/** Applies the answers of the form to the tags of the model text and signature lines. */
export function preencherModelo(modelo: Pick<ModeloMinuta, 'titulo' | 'campos' | 'texto' | 'configuracao'>, valores: Record<string, string>, data: string): MinutaFisica {
  const aplicar = (texto: string) => texto.replace(TAG, (_trecho, chave: string) => { const key = chave.toLowerCase(); const valor = valorCampo(modelo.campos.find(c => c.chave === key), valores[key]); return chave !== key ? valor.toLocaleUpperCase('pt-BR') : valor; });
  const assinaturas = modelo.configuracao.assinaturas.filter(a => a.nome.trim()).map(a => {
    const funcao = a.funcao.trim() ? aplicar(a.funcao.trim()) : '';
    return `________________________________\n${aplicar(a.nome.trim()).toUpperCase()}${funcao && funcao !== LACUNA ? `\n${funcao}` : ''}`;
  });
  const substituir = (node: RichNode): RichNode => {
    if (!node.content) return { ...node, ...(node.text !== undefined ? { text: aplicar(node.text) } : {}) };
    const content: RichNode[] = [];
    let group: RichNode[] = [];
    const flush = () => {
      const joined = group.map(n => n.text ?? '').join('');
      let cursor = 0;
      const append = (start: number, end: number) => { let offset = 0; for (const n of group) { const size = n.text?.length ?? 0; const a = Math.max(start, offset), b = Math.min(end, offset + size); if (b > a) content.push({ ...n, text: joined.slice(a, b) }); offset += size; } };
      for (const match of joined.matchAll(TAG)) {
        const start = match.index ?? 0; append(cursor, start);
        let offset = 0; const marked = group.find(n => { offset += n.text?.length ?? 0; return offset > start + 2; });
        content.push({ ...(marked ?? { type: 'text' }), text: aplicar(match[0]) }); cursor = start + match[0].length;
      }
      append(cursor, joined.length); group = [];
    };
    for (const child of node.content) { if (child.type === 'text') group.push(child); else { flush(); content.push(substituir(child)); } }
    flush(); return { ...node, content };
  };
  const defaults = (node: RichNode): RichNode => ({ ...node, ...(node.type === 'paragraph' ? { attrs: { textAlign: modelo.configuracao.alinhamento, lineSpacing: modelo.configuracao.espacamento * 1.1, ...node.attrs } } : {}), ...(node.content ? { content: node.content.map(defaults) } : {}) });
  const corpo = defaults(substituir(modelo.configuracao.textoFormatado ?? plainToRich(modelo.texto)));
  return {
    conteudoFormatado: { type: 'doc', content: [...(corpo.content ?? []), ...(defaults(plainToRich(assinaturas.join('\n\n'))).content ?? [])] },
    dataFormato: modelo.configuracao.dataFormato, dataAlinhamento: modelo.configuracao.dataAlinhamento, dataNegrito: modelo.configuracao.dataNegrito, dataPosicao: modelo.configuracao.dataPosicao,
    titulo: modelo.titulo.trim().toUpperCase() || 'MODELO SEM TÍTULO',
    conteudo: [aplicar(modelo.texto).trim(), ...assinaturas].filter(Boolean).join('\n\n'),
    data,
    espacamento: modelo.configuracao.espacamento,
    alinhamento: modelo.configuracao.alinhamento,
    somenteTitulo: true,
  };
}

export function dataMinuta(minuta: Pick<MinutaFisica, 'data' | 'dataFormato'>) { return `Boa Vista - ${minuta.dataFormato === 'numerica' ? minuta.data.split('-').reverse().join('/') : dataExtenso(minuta.data)}`; }
