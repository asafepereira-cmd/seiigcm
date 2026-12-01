export function saudacaoPorHorario(agora: Date = new Date(), timeZone = 'America/Boa_Vista'): 'Bom dia' | 'Boa tarde' | 'Boa noite' {
  const hora = Number(
    new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hour12: false }).format(agora),
  );
  if (hora >= 5 && hora < 12) return 'Bom dia';
  if (hora >= 12 && hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function formatarUltimoAcesso(
  iso: string | null | undefined,
  agora: Date = new Date(),
  timeZone = 'America/Boa_Vista',
): string | null {
  if (!iso) return null;
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return null;
  const diaFmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const horaFmt = new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false });
  const diaAcesso = diaFmt.format(data);
  const diaHoje = diaFmt.format(agora);
  const ontem = new Date(agora.getTime() - 86_400_000);
  const diaOntem = diaFmt.format(ontem);
  const hora = horaFmt.format(data);
  if (diaAcesso === diaHoje) return `hoje, ${hora}`;
  if (diaAcesso === diaOntem) return `ontem, ${hora}`;
  const dataBr = new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' }).format(data);
  return `${dataBr}, ${hora}`;
}

export function rotuloPendencia(finalidade: string | null | undefined): string {
  return finalidade === 'ciencia' ? 'Aguardando sua ciência' : 'Aguardando sua assinatura';
}

export function primeiroNomeOuSetor(nome: string, tipoPainel?: string | null, setor?: string | null): string {
  if (tipoPainel === 'setor') return (setor || nome).trim();
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  const primeiro = partes[0] ?? '';
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
}