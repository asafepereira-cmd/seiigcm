CREATE TABLE public.usuario_unidades (
  user_id uuid NOT NULL,
  unidade_id uuid NOT NULL REFERENCES public.unidades(id) ON DELETE CASCADE,
  admin_unidade boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, unidade_id)
);
GRANT SELECT ON public.usuario_unidades TO authenticated;
GRANT ALL ON public.usuario_unidades TO service_role;
ALTER TABLE public.usuario_unidades ENABLE ROW LEVEL SECURITY;
CREATE POLICY usuario_unidades_select ON public.usuario_unidades FOR SELECT TO authenticated
USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX usuario_unidades_unidade_user_idx ON public.usuario_unidades (unidade_id, user_id);

INSERT INTO public.usuario_unidades (user_id, unidade_id, admin_unidade)
SELECT user_id, unidade_id, admin_unidade FROM public.paineis WHERE unidade_id IS NOT NULL
ON CONFLICT (user_id, unidade_id) DO UPDATE SET admin_unidade = EXCLUDED.admin_unidade;

ALTER TABLE public.documentos ADD COLUMN unidade_id uuid REFERENCES public.unidades(id);
UPDATE public.documentos d SET unidade_id = p.unidade_id
FROM public.paineis p WHERE p.user_id = d.criado_por AND p.unidade_id IS NOT NULL AND d.unidade_id IS NULL;
CREATE UNIQUE INDEX documentos_unidade_tipo_ano_numero_unico
ON public.documentos (unidade_id, upper(tipo), ano, numero) WHERE unidade_id IS NOT NULL;

CREATE FUNCTION public.sincronizar_unidade_principal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.unidade_id IS NOT NULL THEN
    INSERT INTO public.usuario_unidades (user_id, unidade_id, admin_unidade)
    VALUES (NEW.user_id, NEW.unidade_id, NEW.admin_unidade)
    ON CONFLICT (user_id, unidade_id) DO UPDATE SET admin_unidade = EXCLUDED.admin_unidade;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER paineis_sincronizar_unidade_principal
AFTER INSERT OR UPDATE OF unidade_id, admin_unidade ON public.paineis
FOR EACH ROW EXECUTE FUNCTION public.sincronizar_unidade_principal();

CREATE FUNCTION public.sigla_unidade_completa(_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH RECURSIVE cadeia AS (
    SELECT id, pai_id, sigla, 0 AS profundidade, ARRAY[id] AS vistos
    FROM public.unidades WHERE id = _id
    UNION ALL
    SELECT u.id, u.pai_id, u.sigla, c.profundidade + 1, c.vistos || u.id
    FROM public.unidades u JOIN cadeia c ON u.id = c.pai_id
    WHERE NOT u.id = ANY(c.vistos) AND c.profundidade < 20
  )
  SELECT CASE WHEN EXISTS (SELECT 1 FROM cadeia)
    THEN 'CEMXXXIII/' || (SELECT string_agg(sigla, '/' ORDER BY profundidade DESC) FROM cadeia)
    ELSE NULL END;
$$;
REVOKE ALL ON FUNCTION public.sigla_unidade_completa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sigla_unidade_completa(uuid) TO authenticated, service_role;

CREATE FUNCTION public.usuario_pode_emitir_unidade(_uid uuid, _unidade uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND _unidade IS NOT NULL
    AND public.conta_ativa(_uid) AND public.unidade_permite(_unidade, 'emitir')
    AND (public.has_role(_uid, 'admin') OR (
      public.has_role(_uid, 'emissor')
      AND EXISTS (SELECT 1 FROM public.paineis p WHERE p.user_id = _uid AND p.ativo AND p.pode_emitir)
      AND EXISTS (SELECT 1 FROM public.usuario_unidades uu WHERE uu.user_id = _uid AND uu.unidade_id = _unidade)
    ));
$$;
REVOKE ALL ON FUNCTION public.usuario_pode_emitir_unidade(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_pode_emitir_unidade(uuid, uuid) TO authenticated, service_role;

CREATE FUNCTION public.pode_emitir_portaria(_uid uuid, _unidade uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_pode_emitir_unidade(_uid, _unidade)
    AND (public.has_role(_uid, 'admin') OR EXISTS (
      SELECT 1 FROM public.usuario_unidades
      WHERE user_id = _uid AND unidade_id = _unidade AND admin_unidade
    ));
$$;
REVOKE ALL ON FUNCTION public.pode_emitir_portaria(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_emitir_portaria(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.pode_emitir(_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.conta_ativa(_uid) AND (public.has_role(_uid, 'admin') OR (
    public.has_role(_uid, 'emissor')
    AND EXISTS (SELECT 1 FROM public.paineis p WHERE p.user_id = _uid AND p.ativo AND p.pode_emitir)
    AND EXISTS (SELECT 1 FROM public.usuario_unidades uu WHERE uu.user_id = _uid AND public.unidade_permite(uu.unidade_id, 'emitir'))
  ));
$$;

CREATE FUNCTION public.proximo_numero_documento_unidade(_tipo text, _unidade uuid) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT public.usuario_pode_emitir_unidade(auth.uid(), _unidade) THEN RAISE EXCEPTION 'Sem permissão para emitir nesta unidade'; END IF;
  IF upper(_tipo) = 'PORTARIA' AND NOT public.pode_emitir_portaria(auth.uid(), _unidade) THEN RAISE EXCEPTION 'Portaria restrita ao gestor da unidade'; END IF;
  SELECT coalesce(max(numero), 0) + 1 INTO n FROM public.documentos
  WHERE unidade_id = _unidade AND upper(tipo) = upper(_tipo)
    AND ano = extract(year FROM now() AT TIME ZONE 'America/Boa_Vista')::integer;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.proximo_numero_documento_unidade(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proximo_numero_documento_unidade(text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.salvar_documento(_id uuid, _dados jsonb, _processo uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $$
DECLARE
  d public.documentos;
  n integer;
  a integer;
  t text;
  u uuid;
  s text;
  data_doc text;
  cidade_doc text;
  resultado uuid;
  p public.processos;
BEGIN
  IF auth.uid() IS NULL OR NOT public.pode_emitir(auth.uid()) THEN RAISE EXCEPTION 'Sem permissão para emissão'; END IF;
  IF _id IS NOT NULL THEN
    SELECT * INTO d FROM public.documentos WHERE id = _id FOR UPDATE;
    IF d.id IS NULL OR (NOT public.has_role(auth.uid(), 'admin') AND d.criado_por IS DISTINCT FROM auth.uid())
      OR (d.processo_id IS NOT NULL AND NOT public.acesso_processo(d.processo_id, auth.uid())) THEN
      RAISE EXCEPTION 'Documento não disponível';
    END IF;
    _processo := d.processo_id;
    t := d.tipo; a := d.ano; n := d.numero; u := d.unidade_id;
    s := coalesce(d.dados->>'sigla', public.sigla_unidade_completa(u), '');
    data_doc := coalesce(d.dados->>'data', to_char(now() AT TIME ZONE 'America/Boa_Vista', 'YYYY-MM-DD'));
    cidade_doc := coalesce(d.dados->>'cidade', 'Boa Vista - RR');
    IF u IS NOT NULL AND NOT public.usuario_pode_emitir_unidade(auth.uid(), u) THEN RAISE EXCEPTION 'Sem permissão para emitir nesta unidade'; END IF;
  ELSE
    u := nullif(_dados->>'unidade_id', '')::uuid;
    t := trim(_dados->>'tipo');
    IF u IS NULL OR t IS NULL OR t = '' THEN RAISE EXCEPTION 'Selecione o tipo e a unidade de origem'; END IF;
    IF upper(t) NOT IN ('OFÍCIO','MEMORANDO','DESPACHO','CIRCULAR','NOTIFICAÇÃO','ORDEM DE SERVIÇO','EDITAL','ATA','RELATÓRIO','CERTIDÃO','DECLARAÇÃO','REQUERIMENTO','TERMO','CONTRATO','PORTARIA') THEN
      RAISE EXCEPTION 'Tipo de documento não permitido';
    END IF;
    IF NOT public.usuario_pode_emitir_unidade(auth.uid(), u) THEN RAISE EXCEPTION 'Sem permissão para emitir nesta unidade'; END IF;
    IF upper(t) = 'PORTARIA' AND NOT public.pode_emitir_portaria(auth.uid(), u) THEN RAISE EXCEPTION 'Portaria restrita ao gestor da unidade'; END IF;
    a := extract(year FROM now() AT TIME ZONE 'America/Boa_Vista')::integer;
    data_doc := to_char(now() AT TIME ZONE 'America/Boa_Vista', 'YYYY-MM-DD');
    cidade_doc := 'Boa Vista - RR';
    s := public.sigla_unidade_completa(u);
    IF s IS NULL THEN RAISE EXCEPTION 'Unidade de origem não encontrada'; END IF;
    PERFORM pg_advisory_xact_lock(873420, hashtext(u::text || ':' || upper(t) || ':' || a::text));
    SELECT coalesce(max(numero), 0) + 1 INTO n FROM public.documentos
    WHERE unidade_id = u AND upper(tipo) = upper(t) AND ano = a;
  END IF;
  IF _processo IS NOT NULL THEN
    SELECT * INTO p FROM public.processos WHERE id = _processo;
    IF p.id IS NULL OR NOT public.acesso_processo(_processo, auth.uid()) OR p.aberto_em IS NULL OR p.encerrado_em IS NOT NULL THEN RAISE EXCEPTION 'Processo não disponível'; END IF;
    _dados := _dados || jsonb_build_object('processo', jsonb_build_object('numero', p.numero, 'ano', extract(year FROM p.created_at AT TIME ZONE 'America/Boa_Vista')::integer, 'tema', p.tema));
  ELSE
    _dados := _dados - 'processo';
  END IF;
  _dados := _dados || jsonb_build_object('numero', n, 'ano', a, 'tipo', t, 'sigla', s, 'cidade', cidade_doc, 'data', data_doc, 'unidade_id', u);
  IF _id IS NULL THEN
    INSERT INTO public.documentos(tipo, numero, ano, assunto, dados, criado_por, processo_id, setor_id, unidade_id)
    VALUES(t, n, a, coalesce(_dados->>'assunto', ''), _dados, auth.uid(), _processo,
      CASE WHEN public.e_setor(auth.uid()) THEN auth.uid() ELSE NULL::uuid END, u)
    RETURNING id INTO resultado;
    RETURN resultado;
  END IF;
  IF d.dados IS NOT DISTINCT FROM _dados AND d.numero = n THEN RETURN d.id; END IF;
  IF d.emitido_em IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.solicitacoes_assinatura WHERE documento_id = d.id AND versao = d.versao AND assinado_em IS NOT NULL) AND d.status = 'enviado' THEN
    UPDATE public.documentos SET emitido_em = NULL WHERE id = d.id;
    UPDATE public.documentos SET dados = _dados, assunto = coalesce(_dados->>'assunto', ''), updated_at = now() WHERE id = d.id;
    UPDATE public.documentos SET emitido_em = now() WHERE id = d.id;
    UPDATE public.solicitacoes_assinatura SET aberto_em = NULL, em_analise_em = NULL WHERE documento_id = d.id AND versao = d.versao;
    RETURN d.id;
  END IF;
  IF d.emitido_em IS NOT NULL AND d.status = 'assinado' AND NOT EXISTS(SELECT 1 FROM public.solicitacoes_assinatura WHERE documento_id = d.id AND versao = d.versao AND gestora LIKE 'emissor:%') THEN
    UPDATE public.documentos SET emitido_em = NULL WHERE id = d.id;
    UPDATE public.documentos SET dados = _dados, assunto = coalesce(_dados->>'assunto', ''), updated_at = now() WHERE id = d.id;
    UPDATE public.documentos SET emitido_em = d.emitido_em, status = 'assinado' WHERE id = d.id;
    RETURN d.id;
  END IF;
  IF d.emitido_em IS NOT NULL THEN
    INSERT INTO public.documento_versoes(documento_id, versao, dados, emitido_em, status, assinaturas)
    SELECT d.id, d.versao, d.dados, d.emitido_em, d.status, coalesce(jsonb_agg(to_jsonb(sol)) FILTER(WHERE sol.id IS NOT NULL), '[]'::jsonb)
    FROM public.solicitacoes_assinatura sol WHERE sol.documento_id = d.id AND sol.versao = d.versao;
    UPDATE public.documentos SET emitido_em = NULL, status = 'desenvolvendo', analise_admin = false, enviado_analise_em = NULL, versao = versao + 1 WHERE id = d.id;
  END IF;
  UPDATE public.documentos SET dados = _dados, assunto = coalesce(_dados->>'assunto', ''), updated_at = now() WHERE id = d.id;
  RETURN d.id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_documento(uuid, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_documento(uuid, jsonb, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.validar_unidade_documento() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND (TG_OP = 'INSERT' OR (OLD.emitido_em IS NULL AND NEW.emitido_em IS NOT NULL))
    AND NEW.unidade_id IS NOT NULL AND NOT public.usuario_pode_emitir_unidade(auth.uid(), NEW.unidade_id) THEN
    RAISE EXCEPTION 'A unidade não está autorizada a emitir documentos';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE INSERT, UPDATE ON public.documentos FROM authenticated;
NOTIFY pgrst, 'reload schema';