export const ATRIBUICOES_HUBSTUDIO = {
  solicitacoes: 'Somente solicitações',
  solicitacoes_noticias: 'Solicitações e notícias',
} as const;

export type AtribuicaoHubstudio = keyof typeof ATRIBUICOES_HUBSTUDIO;

export function rotuloAtribuicaoHubstudio(valor: string) {
  return valor === 'solicitacoes_noticias' ? ATRIBUICOES_HUBSTUDIO.solicitacoes_noticias : ATRIBUICOES_HUBSTUDIO.solicitacoes;
}

/** Conta ligada a uma conta do SEII: entra com o e-mail e a senha do SEII, sem senha própria. */
export function usaAcessoDoSeii(conta: { seii_user_id: string | null }) {
  return Boolean(conta.seii_user_id);
}
