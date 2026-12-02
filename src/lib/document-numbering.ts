import { supabase } from '@/integrations/supabase/client';

export function numeroSeguinte(rows: { tipo: string; ano: number; numero: number }[], tipo: string, ano: number) {
  return rows.reduce((max, row) => row.tipo.toLocaleUpperCase('pt-BR') === tipo.toLocaleUpperCase('pt-BR') && row.ano === ano ? Math.max(max, row.numero) : max, 0) + 1;
}

export async function proximoNumeroDocumento(tipo: string, unidadeId: string) {
  const { data, error } = await supabase.rpc('proximo_numero_documento_unidade', { _tipo: tipo, _unidade: unidadeId });
  if (error) throw new Error(error.message || 'Não foi possível consultar a numeração desta unidade.');
  return data ?? 1;
}