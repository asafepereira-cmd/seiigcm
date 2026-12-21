export const ATRIBUICOES_HUBSTUDIO = {
  solicitacoes: 'Somente solicitações',
  solicitacoes_noticias: 'Solicitações e notícias',
} as const;

export type AtribuicaoHubstudio = keyof typeof ATRIBUICOES_HUBSTUDIO;

export function rotuloAtribuicaoHubstudio(valor: string) {
  return valor === 'solicitacoes_noticias' ? ATRIBUICOES_HUBSTUDIO.solicitacoes_noticias : ATRIBUICOES_HUBSTUDIO.solicitacoes;
}
