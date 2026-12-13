import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export type PedidoMotivo = { titulo: string; descricao?: string; confirmar: (motivo: string) => Promise<void> };

/** Asks for a one-line reason before a destructive action; the reason is stored in the system history. */
export function MotivoDialog({ pedido, onClose }: { pedido: PedidoMotivo | null; onClose: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (pedido) setMotivo(''); }, [pedido]);
  const valido = motivo.trim().length >= 3;
  async function confirmar() {
    if (!pedido || !valido) return;
    setBusy(true);
    try { await pedido.confirmar(motivo.trim()); onClose(); }
    catch (e) { toast.error(e instanceof Error && e.message ? e.message : 'Não foi possível excluir.'); }
    finally { setBusy(false); }
  }
  return <Dialog open={!!pedido} onOpenChange={o => !o && !busy && onClose()}>
    <DialogContent>
      <DialogHeader><DialogTitle>{pedido?.titulo}</DialogTitle><DialogDescription>{pedido?.descricao ?? 'Informe o motivo. Ele fica registrado no histórico do sistema.'}</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); void confirmar(); }}>
        <div><Label htmlFor="motivo-exclusao">Motivo</Label><Input id="motivo-exclusao" autoFocus maxLength={300} value={motivo} onChange={e => setMotivo(e.target.value)} /></div>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" variant="destructive" disabled={busy || !valido}>{busy ? 'Excluindo…' : 'Excluir'}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}
