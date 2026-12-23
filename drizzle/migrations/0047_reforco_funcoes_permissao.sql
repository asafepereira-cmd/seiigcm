CREATE SCHEMA IF NOT EXISTS interno;
REVOKE ALL ON SCHEMA interno FROM PUBLIC;
GRANT USAGE ON SCHEMA interno TO authenticated, service_role;

-- Implementações reais, fora do esquema exposto pela API.
CREATE OR REPLACE FUNCTION interno.conta_ativa(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS(SELECT 1 FROM public.paineis WHERE user_id = _uid AND NOT ativo)
     AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = _uid)
$$;

-- Um papel só vale enquanto a conta não estiver desativada.
CREATE OR REPLACE FUNCTION interno.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND NOT EXISTS(SELECT 1 FROM public.paineis WHERE user_id = _user_id AND NOT ativo)
$$;

CREATE OR REPLACE FUNCTION interno.acesso_processo(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT interno.conta_ativa(_uid) AND EXISTS(SELECT 1 FROM public.processos WHERE id = _id AND (interno.has_role(_uid, 'admin') OR criado_por = _uid OR _uid = ANY(acessos)))
$$;

CREATE OR REPLACE FUNCTION interno.acesso_documento(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT interno.conta_ativa(_uid) AND EXISTS(SELECT 1 FROM public.documentos d WHERE d.id = _id AND (
    interno.has_role(_uid, 'admin') OR d.criado_por = _uid
    OR EXISTS(SELECT 1 FROM public.documento_destinatarios x WHERE x.documento_id = d.id AND x.user_id = _uid)
    OR EXISTS(SELECT 1 FROM public.solicitacoes_assinatura s WHERE s.documento_id = d.id AND (s.gestora = 'user:' || _uid::text OR EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role::text = s.gestora)))
    OR (d.processo_id IS NOT NULL AND interno.acesso_processo(d.processo_id, _uid))))
$$;

CREATE OR REPLACE FUNCTION interno.documento_recebido(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT interno.conta_ativa(_uid) AND EXISTS(SELECT 1 FROM public.documentos d WHERE d.id = _id AND d.criado_por IS DISTINCT FROM _uid AND (
    EXISTS(SELECT 1 FROM public.documento_destinatarios x WHERE x.documento_id = d.id AND x.user_id = _uid)
    OR EXISTS(SELECT 1 FROM public.solicitacoes_assinatura s WHERE s.documento_id = d.id AND s.versao = d.versao AND (s.gestora = 'user:' || _uid::text OR EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role::text = s.gestora)))))
$$;

CREATE OR REPLACE FUNCTION interno.documento_do_autor(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.documentos WHERE id = _id AND criado_por = _uid)
$$;

CREATE OR REPLACE FUNCTION interno.atribuicoes_assinatura(_documento uuid)
RETURNS TABLE(gestora text, atribuicao text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'emissor'::text, p.atribuicao_assinatura
  FROM public.documentos d JOIN public.paineis p ON p.user_id = d.criado_por
  WHERE d.id = _documento AND p.atribuicao_assinatura <> ''
  UNION ALL
  SELECT s.gestora::text, p.atribuicao_assinatura
  FROM public.documentos d
  JOIN public.solicitacoes_assinatura s ON s.documento_id = d.id AND s.versao = d.versao
  JOIN public.paineis p ON p.user_id = COALESCE(
    CASE WHEN s.gestora ~ '^(user|emissor):[0-9a-fA-F-]{36}$' THEN split_part(s.gestora, ':', 2)::uuid END,
    (SELECT r.user_id FROM public.user_roles r WHERE r.role::text = s.gestora LIMIT 1))
  WHERE d.id = _documento AND s.assinado_em IS NOT NULL AND p.atribuicao_assinatura <> ''
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA interno FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA interno TO authenticated, service_role;

-- Funções públicas: quando chamadas diretamente por uma conta conectada (ou dentro de
-- uma política), só respondem sobre a própria conta. Chamadas internas de funções
-- privilegiadas e do servidor continuam podendo conferir outras contas.
CREATE OR REPLACE FUNCTION public.conta_ativa(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT CASE WHEN current_user IN ('anon', 'authenticated') AND _uid IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE interno.conta_ativa(_uid) END
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT CASE WHEN current_user IN ('anon', 'authenticated') AND _user_id IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE interno.has_role(_user_id, _role) END
$$;

CREATE OR REPLACE FUNCTION public.acesso_processo(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT CASE WHEN current_user IN ('anon', 'authenticated') AND _uid IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE interno.acesso_processo(_id, _uid) END
$$;

CREATE OR REPLACE FUNCTION public.acesso_documento(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT CASE WHEN current_user IN ('anon', 'authenticated') AND _uid IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE interno.acesso_documento(_id, _uid) END
$$;

CREATE OR REPLACE FUNCTION public.documento_recebido(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT CASE WHEN current_user IN ('anon', 'authenticated') AND _uid IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE interno.documento_recebido(_id, _uid) END
$$;

CREATE OR REPLACE FUNCTION public.documento_do_autor(_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT CASE WHEN current_user IN ('anon', 'authenticated') AND _uid IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE interno.documento_do_autor(_id, _uid) END
$$;

CREATE OR REPLACE FUNCTION public.atribuicoes_assinatura(_documento uuid)
RETURNS TABLE(gestora text, atribuicao text) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT a.gestora, a.atribuicao FROM interno.atribuicoes_assinatura(_documento) a
  WHERE current_user NOT IN ('anon', 'authenticated') OR interno.acesso_documento(_documento, (SELECT auth.uid()))
$$;

REVOKE EXECUTE ON FUNCTION public.conta_ativa(uuid), public.has_role(uuid, public.app_role), public.acesso_processo(uuid, uuid), public.acesso_documento(uuid, uuid), public.documento_recebido(uuid, uuid), public.documento_do_autor(uuid, uuid), public.atribuicoes_assinatura(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conta_ativa(uuid), public.has_role(uuid, public.app_role), public.acesso_processo(uuid, uuid), public.acesso_documento(uuid, uuid), public.documento_recebido(uuid, uuid), public.documento_do_autor(uuid, uuid), public.atribuicoes_assinatura(uuid) TO authenticated, service_role;