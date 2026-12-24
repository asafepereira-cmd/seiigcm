import { TIPOS_DOCUMENTO } from './tipos-documento';

const semAcento = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** Só tipos do catálogo entram nas instruções da IA; qualquer outro texto vira um termo neutro. */
export function tipoParaRevisao(tipo: string) {
  const alvo = semAcento(tipo);
  return TIPOS_DOCUMENTO.find(item => semAcento(item) === alvo)?.toLowerCase() ?? 'documento oficial';
}

/** Mantém apenas letras, números, espaços e hífen, para o texto não alterar o filtro de busca. */
export function termoBuscaSeguro(busca: string) {
  return busca.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Texto digitado pelo emissor que segue em e-mails: uma linha, sem links e com tamanho limitado. */
export function textoParaEmail(texto: string, limite = 200) {
  const limpo = texto
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo.length > limite ? `${limpo.slice(0, limite - 1).trimEnd()}…` : limpo;
}

/** Um gestor de unidade não altera a própria permissão de assinatura; só o administrador geral. */
export function alteraPropriaAssinatura(p: { alvoId: string; autorId: string; autorAdmin: boolean; atual: boolean; novo: boolean }) {
  return p.alvoId === p.autorId && !p.autorAdmin && p.atual !== p.novo;
}

/** Um anexo de integrante só vale quando o arquivo está na pasta do próprio integrante. */
export function caminhoDoIntegrante(caminho: string, integranteId: string) {
  return /^[0-9a-f-]{36}$/i.test(integranteId)
    && new RegExp(`^${integranteId}/[a-f0-9-]+\\.(pdf|jpe?g|png)$`, 'i').test(caminho);
}
