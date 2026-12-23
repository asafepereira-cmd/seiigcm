/** Entrega o arquivo dentro da própria resposta, sem criar link temporário que sobreviva à perda de acesso. */
export async function arquivoComoDataUrl(arquivo: Blob, mime: string) {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binario)}`;
}
