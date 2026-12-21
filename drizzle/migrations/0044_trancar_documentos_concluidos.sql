CREATE OR REPLACE FUNCTION public.impedir_edicao_documento_concluido()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'assinado' AND (
    NEW.dados IS DISTINCT FROM OLD.dados OR NEW.assunto IS DISTINCT FROM OLD.assunto
    OR NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.numero IS DISTINCT FROM OLD.numero
    OR NEW.ano IS DISTINCT FROM OLD.ano OR NEW.unidade_id IS DISTINCT FROM OLD.unidade_id
    OR NEW.versao IS DISTINCT FROM OLD.versao OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.emitido_em IS DISTINCT FROM OLD.emitido_em OR NEW.criado_por IS DISTINCT FROM OLD.criado_por
  ) THEN
    RAISE EXCEPTION 'Documento concluído: todas as assinaturas foram finalizadas. O conteúdo não pode mais ser editado.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER documento_concluido_imutavel BEFORE UPDATE ON public.documentos
FOR EACH ROW EXECUTE FUNCTION public.impedir_edicao_documento_concluido();