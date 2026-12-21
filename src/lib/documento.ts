import type { RichNode } from "./rich-text";

export type Participante = { nome: string; funcao: string };

export type Despacho = "pedagogica" | "administrativa" | "ambas";
export type AlinhamentoIdentificacao = "left" | "center" | "right";

export const GESTORAS = {
  pedagogica: { nome: "NUBIA PAULO DA COSTA ANDRADE", cargo: "Gestora Pedagógica do CEM XXIII" },
  administrativa: { nome: "ADRIANA ROSADO MAIA OLIVEIRA DOMINGUES", cargo: "Gestora Administrativa do CEM XXIII" },
};

export function assinantesDespacho(opcao?: Despacho) {
  if (opcao === "ambas") return [GESTORAS.administrativa, GESTORAS.pedagogica];
  if (opcao === "administrativa") return [GESTORAS.administrativa];
  if (opcao === "pedagogica") return [GESTORAS.pedagogica];
  return [];
}

export function assinantesFisicos(doc: Pick<Documento, "assinante" | "cargo" | "signatariosFisicos">) {
  const autor = doc.assinante.trim() ? [{ nome: doc.assinante, funcao: doc.cargo }] : [];
  return [...autor, ...(doc.signatariosFisicos ?? [])]
    .filter(item => item.nome.trim())
    .filter((item, index, todos) => todos.findIndex(outro => outro.nome.trim().toLocaleLowerCase("pt-BR") === item.nome.trim().toLocaleLowerCase("pt-BR")) === index);
}

export type Documento = {
  setor?: string;
  unidade_id?: string;
  tipo: string;
  editalQualificador?: string;
  numero: number;
  ano: number;
  sigla: string;
  identificacaoAlinhamento?: AlinhamentoIdentificacao;
  dataTexto?: string;
  dataPosicao?: "acimaAssunto" | "final";
  dataNegrito?: boolean;
  dataAlinhamento?: AlinhamentoIdentificacao;
  cidade: string;
  data: string; // yyyy-mm-dd
  para: string;
  unidadeDestinoId?: string;
  identificacao?: string;
  identificacaoFormatada?: RichNode | undefined;
  de: string;
  assunto: string;
  vocativo: string;
  corpo: string;
  corpoFormatado?: RichNode | undefined;
  fotos?: { src: string; legenda: string; largura: number; altura: number }[];
  anexos?: { src: string; legenda: string; largura: number; altura: number }[];
  tituloLista: string;
  lista: Participante[];
  fecho: string;
  assinante: string;
  cargo: string;
  assinaturaPng?: string;
  assinaturaModo?: "eletronica" | "fisica";
  signatariosFisicos?: Participante[];
  despacho?: Despacho;
  processo?: { numero: number; ano: number; tema: string };
};

export const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function dataExtenso(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "";
  return `${d} de ${MESES[m - 1]} de ${y}`;
}

export function numeroFormatado(doc: Pick<Documento, "tipo" | "numero" | "ano" | "sigla">) {
  return `${doc.tipo.toUpperCase()} ${String(doc.numero).padStart(3, "0")}/${doc.ano}/${doc.sigla}`;
}

export function processoFormatado(processo: { numero: number; ano: number }) {
  return `PROCESSO INTERNO ${String(processo.numero).padStart(3, "0")}/${processo.ano}`;
}

export function identificacaoDocumento(doc: Documento) {
  if (doc.tipo === 'Portaria') return `PORTARIA N° ${doc.numero}/${doc.sigla}, DE ${doc.data.split('-')[2]} DE ${MESES[Number(doc.data.split('-')[1]) - 1]?.toLocaleUpperCase('pt-BR')} DE ${doc.ano}.`;
  if (doc.tipo === 'Edital') return `EDITAL${doc.editalQualificador?.trim() ? ` ${doc.editalQualificador.trim().toUpperCase()}` : ''} ${String(doc.numero).padStart(3, '0')}/${doc.ano}/${doc.sigla}`;
  return numeroFormatado(doc);
}

export function alinhamentoIdentificacao(doc: Pick<Documento, 'tipo' | 'identificacaoAlinhamento'>): AlinhamentoIdentificacao {
  return doc.identificacaoAlinhamento ?? (documentoSemDestinatario(doc.tipo) ? 'center' : 'left');
}

export function usaIdentificacaoLivre(tipo: string) {
  return ['ofício', 'memorando', 'despacho', 'circular', 'notificação', 'ordem de serviço', 'requerimento', 'declaração', 'certidão', 'relatório', 'ata'].includes(tipo.toLocaleLowerCase('pt-BR'));
}

export function textoIdentificacao(doc: Documento) {
  if (doc.identificacao !== undefined) return doc.identificacao;
  return doc.para.trim() ? `${tratamentoDestinatario(doc.para)}\n\n${doc.para}` : '';
}

function tratamentoDestinatario(destinatario: string) {
  const normalizado = destinatario.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  return /\bgest(?:ao|ora)\s+pedagogica\b/.test(normalizado) ? 'À' : 'À(ao)';
}

export function identificacaoDestinatario(nome: string, funcao = '') {
  return [tratamentoDestinatario(`${nome} ${funcao}`), nome.trim().toLocaleUpperCase('pt-BR'), funcao.trim()].filter(Boolean).join('\n');
}

export function numeroValido(numero: number) {
  return Number.isSafeInteger(numero) && numero > 0;
}

export function documentoSemDestinatario(tipo: string) { return ['edital','termo','contrato','portaria'].includes(tipo.toLocaleLowerCase('pt-BR')); }

export function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function modeloGravacao(numero: number, titular?: {nome: string; funcao: string}): Documento {
  return {
    tipo: "Ofício",
    numero,
    ano: new Date().getFullYear(),
    sigla: "CEMXXXIII/GCM/CCM",
    cidade: "Boa Vista",
    data: hojeISO(),
    para: "",
    de: titular ? `${titular.nome} — ${titular.funcao}` : "Coordenação de Comunicação e Mídia do CEMXXXIII",
    assunto: "",
    vocativo: "",
    corpo: "",
    tituloLista: "Equipe envolvida",
    lista: [],
    fecho: "Sem mais para o momento, coloco-me à disposição para quaisquer esclarecimentos.",
    assinante: titular?.nome ?? "ASAFE PEREIRA DA SILVA FELIX",
    cargo: titular?.funcao ?? "Coordenador de Comunicação e Mídia - CEM XXXIII",
  };
}

export function siglaSetor(setor: string) {
  const ignorar = new Set(["de","da","do","das","dos","e","cem","xxxiii","cemxxxiii"]);
  const iniciais = setor.split(/\s+/).filter(w => w && !ignorar.has(w.toLowerCase())).map(w => w.charAt(0).toUpperCase()).join(".");
  return `CEMXXXIII/${iniciais || "SETOR"}`;
}

export function formatoDataDocumento(doc: Documento) {
  return { posicao: doc.dataPosicao ?? (doc.tipo === "Edital" ? "final" : "acimaAssunto"), negrito: doc.dataNegrito ?? true, alinhamento: doc.dataAlinhamento ?? "right", texto: doc.dataTexto ?? `${doc.cidade} - ${dataExtenso(doc.data)}`, separada: doc.tipo !== "Portaria" };
}
