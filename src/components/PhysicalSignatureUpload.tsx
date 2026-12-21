import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { prepararDigitalizacaoFisica, validarDigitalizacaoFisica } from '@/lib/assinatura-fisica.functions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export function PhysicalSignatureUpload({ documentoId, titulo, open, onClose, onValidated }: {
  documentoId: string; titulo: string; open: boolean; onClose: () => void; onValidated: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const preparar = useServerFn(prepararDigitalizacaoFisica);
  const validar = useServerFn(validarDigitalizacaoFisica);

  async function enviar() {
    if (!file) return;
    setSending(true);
    try {
      const dados = { documentoId, nome: file.name, mimeType: file.type as 'application/pdf' | 'image/jpeg' | 'image/png', tamanho: file.size };
      const preparado = await preparar({ data: dados });
      const { error } = await supabase.storage.from('assinaturas-fisicas').uploadToSignedUrl(preparado.path, preparado.token, file, { contentType: file.type });
      if (error) throw error;
      await validar({ data: { ...dados, path: preparado.path } });
      toast.success('Digitalização validada. O documento agora está assinado.');
      setFile(null); onClose(); onValidated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível validar a digitalização.');
    } finally { setSending(false); }
  }

  return <Dialog open={open} onOpenChange={value => { if (!value && !sending) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Digitalização assinada</DialogTitle></DialogHeader>
      <p className="text-sm font-semibold break-words">{titulo}</p>
      <p className="text-sm text-muted-foreground">Envie o documento completo após as assinaturas à caneta. O sistema confere integridade, formato, tamanho e hash; isso não comprova a autoria das assinaturas. A validação é feita pela administração do sistema ou da unidade, nunca pelo próprio emissor.</p>
      <Input aria-label="Arquivo da digitalização assinada" type="file" accept="application/pdf,image/jpeg,image/png" disabled={sending} onChange={event => {
        const selected = event.target.files?.[0] ?? null;
        if (selected && selected.size > 15 * 1024 * 1024) { toast.error('O arquivo deve ter no máximo 15 MB.'); event.target.value = ''; return; }
        setFile(selected);
      }} />
      {file && <p className="text-xs break-words">{file.name} — {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
      <Button className="w-full" disabled={!file || sending} onClick={() => void enviar()}><Upload className="size-4" />{sending ? 'Enviando e validando…' : 'Enviar e validar assinatura'}</Button>
    </DialogContent>
  </Dialog>;
}
