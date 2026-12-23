/** Abre em nova aba um arquivo já recebido (Blob ou data URL), sem link público. */
export async function abrirArquivo(origem: Blob | string) {
  const blob = typeof origem === 'string' ? await (await fetch(origem)).blob() : origem;
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
