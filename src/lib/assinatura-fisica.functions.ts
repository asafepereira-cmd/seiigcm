import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

const arquivoSchema = z.object({
  documentoId: z.string().uuid(),
  nome: z.string().trim().min(1).max(200),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  tamanho: z.number().int().positive().max(15 * 1024 * 1024),
});

// Só a administração do sistema, ou um administrador da unidade que não seja o emissor, valida a digitalização.
async function documentoFisico(context: { supabase: any; userId: string }, documentoId: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: documento, error } = await supabaseAdmin.from('documentos').select('id,dados,criado_por,versao,status,unidade_id').eq('id', documentoId).maybeSingle();
  if (error || !documento) throw new Error('Documento indisponível para esta conta.');
  const [{ data: admin }, { data: ativa }, { data: gestor }] = await Promise.all([
    context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
    context.supabase.rpc('conta_ativa', { _uid: context.userId }),
    documento.unidade_id ? context.supabase.rpc('gestor_unidade_atual', { _unidade: documento.unidade_id }) : Promise.resolve({ data: false }),
  ]);
  const autorizado = Boolean(ativa) && (Boolean(admin) || (Boolean(gestor) && documento.criado_por !== context.userId));
  if (!autorizado) throw new Error('A digitalização precisa ser validada pela administração do sistema ou da unidade, e não pelo próprio emissor.');
  if ((documento.dados as Record<string, unknown>)['assinaturaModo'] !== 'fisica') throw new Error('Este documento não usa assinatura física.');
  return documento;
}

export const prepararDigitalizacaoFisica = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => arquivoSchema.parse(value))
  .handler(async ({ data, context }) => {
    const documento = await documentoFisico(context, data.documentoId);
    const extensao = data.mimeType === 'application/pdf' ? 'pdf' : data.mimeType === 'image/png' ? 'png' : 'jpg';
    const path = `${documento.id}/${documento.versao}/${crypto.randomUUID()}.${extensao}`;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: upload, error } = await supabaseAdmin.storage.from('assinaturas-fisicas').createSignedUploadUrl(path);
    if (error || !upload) throw new Error('Não foi possível preparar o envio da digitalização.');
    return { path, token: upload.token, versao: documento.versao as number };
  });

export const validarDigitalizacaoFisica = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => arquivoSchema.extend({ path: z.string().max(500) }).parse(value))
  .handler(async ({ data, context }) => {
    const documento = await documentoFisico(context, data.documentoId);
    if (!data.path.startsWith(`${documento.id}/${documento.versao}/`)) throw new Error('O arquivo não pertence à versão atual do documento.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: blob, error: downloadError } = await supabaseAdmin.storage.from('assinaturas-fisicas').download(data.path);
    if (downloadError || !blob) throw new Error('A digitalização não foi encontrada. Envie novamente.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length !== data.tamanho || bytes.length < 8) throw new Error('O arquivo está incompleto ou vazio.');
    const ascii = (inicio: number, fim: number) => String.fromCharCode(...bytes.slice(inicio, fim));
    const formatoValido = data.mimeType === 'application/pdf'
      ? ascii(0, 5) === '%PDF-' && ascii(Math.max(0, bytes.length - 2048), bytes.length).includes('%%EOF')
      : data.mimeType === 'image/png'
        ? bytes[0] === 0x89 && ascii(1, 4) === 'PNG'
        : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
    if (!formatoValido) throw new Error('O conteúdo do arquivo não corresponde a um PDF, JPG ou PNG íntegro.');
    const digest = await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer);
    const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const auditoria = {
      integridade: 'validado',
      formato: data.mimeType,
      tamanho: bytes.length,
      verificacoes: ['Arquivo disponível na área privada', 'Tamanho conferido', 'Assinatura do formato conferida', 'SHA-256 registrado'],
      observacao: 'A validação automática confere a integridade do arquivo, não a autoria das assinaturas manuscritas.',
    };
    const { error } = await supabaseAdmin.rpc('concluir_assinatura_fisica', {
      _documento: documento.id, _versao: documento.versao, _caminho: data.path,
      _nome_arquivo: data.nome, _mime_type: data.mimeType, _tamanho: bytes.length,
      _sha256: sha256, _usuario: context.userId, _auditoria: auditoria,
    });
    if (error) throw new Error(error.message || 'Não foi possível concluir a validação.');
    return { ok: true, sha256 };
  });
