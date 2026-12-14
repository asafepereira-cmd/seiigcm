CREATE TABLE public.documento_assinaturas_fisicas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_id uuid NOT NULL REFERENCES public.documentos(id) ON DELETE CASCADE,
  versao integer NOT NULL,
  caminho text NOT NULL UNIQUE,
  nome_arquivo text NOT NULL,
  mime_type text NOT NULL,
  tamanho bigint NOT NULL,
  sha256 text NOT NULL,
  enviado_por uuid NOT NULL,
  validado_em timestamptz NOT NULL DEFAULT now(),
  auditoria jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(documento_id, versao)
);
GRANT SELECT ON public.documento_assinaturas_fisicas TO authenticated;
GRANT ALL ON public.documento_assinaturas_fisicas TO service_role;
ALTER TABLE public.documento_assinaturas_fisicas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Emissor e administrador consultam digitalizacao"
ON public.documento_assinaturas_fisicas FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.documentos d
  WHERE d.id = documento_id
    AND (d.criado_por = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')))
));
CREATE INDEX documento_assinaturas_fisicas_documento_idx ON public.documento_assinaturas_fisicas(documento_id, versao);
CREATE INDEX documento_assinaturas_fisicas_enviado_por_idx ON public.documento_assinaturas_fisicas(enviado_por);

CREATE OR REPLACE FUNCTION public.impedir_eletronica_em_documento_fisico()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE modo text;
BEGIN
  SELECT d.dados->>'assinaturaModo' INTO modo FROM public.documentos d WHERE d.id = NEW.documento_id;
  IF modo = 'fisica' THEN
    RAISE EXCEPTION 'Este documento usa assinatura física. Envie a digitalização assinada para concluir.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.impedir_eletronica_em_documento_fisico() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.impedir_eletronica_em_documento_fisico() TO service_role;
CREATE TRIGGER documento_fisico_sem_assinatura_eletronica
BEFORE INSERT OR UPDATE OF documento_id ON public.solicitacoes_assinatura
FOR EACH ROW EXECUTE FUNCTION public.impedir_eletronica_em_documento_fisico();

CREATE OR REPLACE FUNCTION public.concluir_assinatura_fisica(
  _documento uuid, _versao integer, _caminho text, _nome_arquivo text,
  _mime_type text, _tamanho bigint, _sha256 text, _usuario uuid, _auditoria jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE registro_id uuid := gen_random_uuid();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.documentos WHERE id = _documento AND versao = _versao AND dados->>'assinaturaModo' = 'fisica') THEN
    RAISE EXCEPTION 'Documento físico ou versão não encontrada.';
  END IF;
  IF _tamanho <= 0 OR _tamanho > 15728640 OR _sha256 !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Auditoria do arquivo inválida.';
  END IF;
  INSERT INTO public.documento_assinaturas_fisicas(
    id,documento_id,versao,caminho,nome_arquivo,mime_type,tamanho,sha256,enviado_por,auditoria
  ) VALUES(registro_id,_documento,_versao,_caminho,_nome_arquivo,_mime_type,_tamanho,_sha256,_usuario,_auditoria);
  UPDATE public.documentos SET status = 'assinado', emitido_em = coalesce(emitido_em, now()), updated_at = now()
  WHERE id = _documento AND versao = _versao;
  INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,autor_id,detalhes)
  SELECT 'documento',d.id,d.unidade_id,'Assinatura física validada',identificacao,_usuario,jsonb_build_object('versao',_versao,'sha256',_sha256,'auditoria',_auditoria)
  FROM public.documentos d, LATERAL (SELECT coalesce(nullif(d.dados->>'tipo',''),'Documento') || ' ' || d.numero || '/' || d.ano AS identificacao) i
  WHERE d.id = _documento;
  RETURN registro_id;
END;
$$;
REVOKE ALL ON FUNCTION public.concluir_assinatura_fisica(uuid,integer,text,text,text,bigint,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_assinatura_fisica(uuid,integer,text,text,text,bigint,text,uuid,jsonb) TO service_role;

CREATE POLICY "Emissores enviam digitalizacao fisica" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'assinaturas-fisicas'
  AND EXISTS (
    SELECT 1 FROM public.documentos d
    WHERE d.id::text = (storage.foldername(name))[1]
      AND (d.criado_por = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')))
  )
);