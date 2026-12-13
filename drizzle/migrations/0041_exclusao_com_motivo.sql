CREATE OR REPLACE FUNCTION public.excluir_documento_com_motivo(_id uuid, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d public.documentos; m text := trim(coalesce(_motivo,''));
BEGIN
IF length(m) < 3 OR length(m) > 300 THEN RAISE EXCEPTION 'Informe o motivo da exclusão.'; END IF;
SELECT * INTO d FROM public.documentos WHERE id=_id;
IF d.id IS NULL THEN RAISE EXCEPTION 'Exclusão não autorizada'; END IF;
PERFORM public.excluir_documento(_id);
INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,autor_id,detalhes)
VALUES('documento',_id,d.unidade_id,'Exclusão',
  upper(d.tipo)||' '||lpad(d.numero::text,3,'0')||'/'||d.ano||coalesce('/'||nullif(d.dados->>'sigla',''),''),
  auth.uid(), jsonb_build_object('motivo',m,'assunto',d.assunto,'status',d.status,'versao',d.versao));
END $$;
REVOKE ALL ON FUNCTION public.excluir_documento_com_motivo(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_documento_com_motivo(uuid,text) TO authenticated;