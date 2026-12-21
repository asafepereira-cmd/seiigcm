CREATE OR REPLACE FUNCTION public.gestor_da_unidade(_uid uuid, _unidade uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH RECURSIVE cadeia AS (
    SELECT id, pai_id FROM public.unidades WHERE id = _unidade
    UNION ALL
    SELECT u.id, u.pai_id FROM public.unidades u JOIN cadeia c ON u.id = c.pai_id
  )
  SELECT _unidade IS NOT NULL AND _uid IS NOT NULL AND public.conta_ativa(_uid) AND (
    EXISTS (SELECT 1 FROM cadeia c JOIN public.usuario_unidades uu ON uu.unidade_id = c.id WHERE uu.user_id = _uid AND uu.admin_unidade)
    OR EXISTS (SELECT 1 FROM cadeia c JOIN public.paineis p ON p.unidade_id = c.id WHERE p.user_id = _uid AND p.admin_unidade)
  );
$function$;
REVOKE ALL ON FUNCTION public.gestor_da_unidade(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gestor_da_unidade(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.encaminhar_documento(_id uuid, _signatarios jsonb, _prioridade text DEFAULT 'normal'::text, _prazo date DEFAULT NULL::date, _termo text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE d public.documentos; e jsonb; chave text; finalidade text; BEGIN
IF NOT (public.has_role(auth.uid(),'admin') OR public.pode_emitir(auth.uid())) OR NOT public.conta_ativa(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito'; END IF;
SELECT * INTO d FROM public.documentos WHERE id=_id FOR UPDATE;
IF d.id IS NULL OR (NOT public.has_role(auth.uid(),'admin') AND d.criado_por IS DISTINCT FROM auth.uid()) OR jsonb_array_length(_signatarios)<1 OR jsonb_array_length(_signatarios)>10 OR _prioridade NOT IN ('normal','alta') THEN RAISE EXCEPTION 'Envio inválido'; END IF;
FOR e IN SELECT * FROM jsonb_array_elements(_signatarios) LOOP
finalidade:=coalesce(e->>'finalidade','deferimento'); IF finalidade NOT IN ('ciencia','deferimento') THEN RAISE EXCEPTION 'Finalidade inválida'; END IF;
IF e->>'gestora' IN ('pedagogica','administrativa') THEN chave:=e->>'gestora'; IF EXISTS(SELECT 1 FROM public.user_roles WHERE role::text=chave AND NOT public.permissao_painel(user_id,'assinar')) THEN RAISE EXCEPTION 'Assinatura desativada'; END IF;
ELSE IF length(trim(coalesce(e->>'nome','')))<1 OR length(trim(coalesce(e->>'funcao','')))<1 THEN RAISE EXCEPTION 'Informe nome e função'; END IF;
IF coalesce(e->>'user_id','')<>'' THEN IF NOT public.permissao_painel((e->>'user_id')::uuid,'assinar') THEN RAISE EXCEPTION 'Painel sem assinatura'; END IF; chave:='user:'||(e->>'user_id');
ELSE
 IF NOT (public.has_role(auth.uid(),'admin') OR public.gestor_da_unidade(auth.uid(), d.unidade_id)) THEN RAISE EXCEPTION 'Somente a administração do sistema ou da unidade pode incluir signatário externo sem conta.'; END IF;
 chave:='extra:'||gen_random_uuid()::text; END IF; END IF;
IF EXISTS(SELECT 1 FROM public.solicitacoes_assinatura WHERE documento_id=_id AND versao=d.versao AND gestora=chave) THEN CONTINUE; END IF;
INSERT INTO public.solicitacoes_assinatura(documento_id,gestora,token,signatario_nome,signatario_funcao,termo,versao,finalidade) VALUES(_id,chave,replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),e->>'nome',e->>'funcao',_termo,d.versao,finalidade);
END LOOP;
UPDATE public.documentos SET analise_admin=false,status=CASE WHEN EXISTS(SELECT 1 FROM public.solicitacoes_assinatura WHERE documento_id=_id AND versao=d.versao AND assinado_em IS NULL) THEN 'enviado' ELSE 'assinado' END,emitido_em=coalesce(emitido_em,now()),updated_at=now(),prioridade=_prioridade,prazo=_prazo WHERE id=_id;
END $function$;

CREATE OR REPLACE FUNCTION public.concluir_assinatura_fisica(_documento uuid, _versao integer, _caminho text, _nome_arquivo text, _mime_type text, _tamanho bigint, _sha256 text, _usuario uuid, _auditoria jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE registro_id uuid := gen_random_uuid(); d public.documentos;
BEGIN
  SELECT * INTO d FROM public.documentos WHERE id = _documento AND versao = _versao AND dados->>'assinaturaModo' = 'fisica' FOR UPDATE;
  IF d.id IS NULL THEN
    RAISE EXCEPTION 'Documento físico ou versão não encontrada.';
  END IF;
  IF NOT (public.has_role(_usuario,'admin') AND public.conta_ativa(_usuario))
     AND NOT (public.gestor_da_unidade(_usuario, d.unidade_id) AND d.criado_por IS DISTINCT FROM _usuario) THEN
    RAISE EXCEPTION 'A digitalização precisa ser validada pela administração do sistema ou da unidade, e não pelo próprio emissor.';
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
  VALUES('documento',d.id,d.unidade_id,'Assinatura física validada',coalesce(nullif(d.dados->>'tipo',''),'Documento') || ' ' || d.numero || '/' || d.ano,_usuario,jsonb_build_object('versao',_versao,'sha256',_sha256,'auditoria',_auditoria));
  RETURN registro_id;
END;
$function$;

DROP POLICY "Usuarios consultam modelos de minuta" ON public.modelos_minuta;
CREATE POLICY "Contas ativas consultam modelos de minuta" ON public.modelos_minuta
  FOR SELECT TO authenticated USING ((SELECT public.conta_ativa((SELECT auth.uid()))));