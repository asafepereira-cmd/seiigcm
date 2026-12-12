export const NOME_ESCOLA = 'COLÉGIO ESTADUAL MILITARIZADO FERNANDO GRANGEIRO DE MENEZES';

export const LEMA_ESTADUAL = 'Amazônia: patrimônio dos brasileiros';
export const GOVERNO_ESTADUAL = 'Governo do Estado de Roraima';
export const ATRIBUICAO_ASSINATURA_PADRAO = 'conforme Art. 25 da Portaria N° 1/CEMXXXIII/GCM/CCM/DIT, de 07 de dezembro de 2026';

/** Legal basis shown at the end of a signature stamp; empty accounts fall back to the default. */
export function atribuicaoAssinatura(texto?: string | null) {
  const limpo = (texto ?? '').trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
  return (limpo || ATRIBUICAO_ASSINATURA_PADRAO).replace(/^Conforme(?=\s)/, 'conforme');
}

export function corrigirNome(nome: string) {
  const separado = nome.replace(/silvafelix/gi, match => match === match.toUpperCase() ? 'SILVA FELIX' : 'Silva Felix');
  return separado.trim().toUpperCase() === 'ASAFE PEREIRA DA SILVA FELIX' ? 'ASAFE PEREIRA DA SILVA FELIX' : separado;
}

export function identidadeEmissor(documento: { assinante?: string; cargo?: string }, painel?: { nome?: string; funcao?: string } | null) {
  const institucional = (cargo?: string) => cargo?.trim() && !/^(administrador|admin|emissor)$/i.test(cargo.trim()) ? cargo.trim() : '';
  return { nome: corrigirNome(painel?.nome?.trim() || documento.assinante?.trim() || ''), funcao: institucional(documento.cargo) || institucional(painel?.funcao) };
}