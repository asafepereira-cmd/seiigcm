ALTER TABLE public.paineis
  ADD COLUMN IF NOT EXISTS admin_unidade boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pode_criar_usuarios_unidade boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tramitacao_escopo text NOT NULL DEFAULT 'todos';

ALTER TABLE public.paineis
  DROP CONSTRAINT IF EXISTS paineis_tramitacao_escopo_check;

ALTER TABLE public.paineis
  ADD CONSTRAINT paineis_tramitacao_escopo_check
  CHECK (tramitacao_escopo IN ('unidade', 'todos'));

CREATE OR REPLACE FUNCTION public.unidade_raiz(_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH RECURSIVE cadeia AS (
    SELECT id, pai_id, 0 AS profundidade
    FROM public.unidades
    WHERE id = _id
    UNION ALL
    SELECT u.id, u.pai_id, c.profundidade + 1
    FROM public.unidades u
    JOIN cadeia c ON u.id = c.pai_id
    WHERE c.profundidade < 20
  )
  SELECT id
  FROM cadeia
  WHERE pai_id IS NULL
  ORDER BY profundidade DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.tramitacao_permitida(_remetente uuid, _destinatario uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  escopo text;
  unidade_origem uuid;
  unidade_destino uuid;
BEGIN
  IF _remetente IS NULL OR _destinatario IS NULL OR _remetente = _destinatario THEN
    RETURN true;
  END IF;

  SELECT p.tramitacao_escopo, p.unidade_id
    INTO escopo, unidade_origem
  FROM public.paineis p
  WHERE p.user_id = _remetente;

  IF coalesce(escopo, 'todos') <> 'unidade' THEN
    RETURN true;
  END IF;

  IF unidade_origem IS NULL THEN
    RETURN false;
  END IF;

  SELECT p.unidade_id
    INTO unidade_destino
  FROM public.paineis p
  WHERE p.user_id = _destinatario;

  IF unidade_destino IS NULL THEN
    RETURN false;
  END IF;

  RETURN public.unidade_raiz(unidade_origem) = public.unidade_raiz(unidade_destino);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.unidade_raiz(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidade_raiz(uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.tramitacao_permitida(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tramitacao_permitida(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validar_unidade_destinatario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  alvo uuid;
BEGIN
  IF TG_TABLE_NAME = 'documento_destinatarios' THEN
    alvo := NEW.user_id;
  ELSIF NEW.gestora LIKE 'user:%' THEN
    alvo := substring(NEW.gestora FROM 6)::uuid;
  ELSIF NEW.gestora IN ('admin', 'pedagogica', 'administrativa') THEN
    SELECT user_id INTO alvo FROM public.user_roles WHERE role::text = NEW.gestora LIMIT 1;
  END IF;

  IF alvo IS NOT NULL AND NOT public.unidade_permite((SELECT unidade_id FROM public.paineis WHERE user_id = alvo), 'receber') THEN
    RAISE EXCEPTION 'A unidade de destino não está autorizada a receber documentos';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.unidade_permite((SELECT unidade_id FROM public.paineis WHERE user_id = auth.uid()), 'emitir') THEN
    RAISE EXCEPTION 'A unidade não está autorizada a emitir documentos';
  END IF;

  IF auth.uid() IS NOT NULL AND alvo IS NOT NULL AND NOT public.tramitacao_permitida(auth.uid(), alvo) THEN
    RAISE EXCEPTION 'Sua conta está autorizada a tramitar documentos apenas na unidade principal vinculada';
  END IF;

  RETURN NEW;
END;
$function$;