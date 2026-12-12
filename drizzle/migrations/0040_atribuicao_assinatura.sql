ALTER TABLE public.paineis ADD COLUMN IF NOT EXISTS atribuicao_assinatura text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.atribuicoes_assinatura(_documento uuid)
RETURNS TABLE(gestora text, atribuicao text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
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
REVOKE ALL ON FUNCTION public.atribuicoes_assinatura(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.atribuicoes_assinatura(uuid) TO anon, authenticated, service_role;