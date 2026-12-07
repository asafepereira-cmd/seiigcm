ALTER TABLE public.unidades ADD COLUMN encerrado_em timestamptz, ADD COLUMN motivo_encerramento text;
ALTER TABLE public.paineis ADD COLUMN encerrado_em timestamptz, ADD COLUMN motivo_encerramento text;
CREATE TABLE public.historico_institucional (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entidade text NOT NULL, entidade_id uuid NOT NULL, unidade_id uuid, evento text NOT NULL, nome text NOT NULL, autor_id uuid, ocorrido_em timestamptz NOT NULL DEFAULT now(), detalhes jsonb NOT NULL DEFAULT '{}'::jsonb);
GRANT SELECT ON public.historico_institucional TO authenticated;
GRANT ALL ON public.historico_institucional TO service_role;
ALTER TABLE public.historico_institucional ENABLE ROW LEVEL SECURITY;
CREATE POLICY historico_admin ON public.historico_institucional FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE INDEX historico_entidade_idx ON public.historico_institucional(entidade, entidade_id, ocorrido_em);
CREATE INDEX historico_unidade_idx ON public.historico_institucional(unidade_id, ocorrido_em);
CREATE INDEX historico_autor_idx ON public.historico_institucional(autor_id);
INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,ocorrido_em,detalhes) SELECT 'unidade',id,id,'Criação',nome,created_at,jsonb_build_object('registro_inicial',true,'sigla',sigla) FROM public.unidades;
INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,ocorrido_em,detalhes) SELECT 'conta',user_id,unidade_id,'Criação do painel',nome,created_at,jsonb_build_object('registro_inicial',true,'funcao',funcao) FROM public.paineis;
INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,ocorrido_em,detalhes) SELECT 'vinculo',v.user_id,v.unidade_id,'Participação registrada',coalesce(p.nome,'Conta'),v.created_at,jsonb_build_object('registro_inicial',true) FROM public.usuario_unidades v LEFT JOIN public.paineis p ON p.user_id=v.user_id;
INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,detalhes) SELECT 'integrante',id,unidade_id,'Participação atual registrada',nome,jsonb_build_object('registro_inicial',true) FROM public.integrantes WHERE unidade_id IS NOT NULL;
CREATE FUNCTION public.auditar_institucional() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n jsonb; o jsonb; ent text; eid uuid; uid uuid; titulo text; evento_nome text;
BEGIN
n:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
o:=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
IF TG_OP='UPDATE' AND n=o THEN RETURN NEW; END IF;
ent:=CASE TG_TABLE_NAME WHEN 'unidades' THEN 'unidade' WHEN 'paineis' THEN 'conta' WHEN 'usuario_unidades' THEN 'vinculo' ELSE 'integrante' END;
eid:=coalesce(n->>'user_id',n->>'id')::uuid;
uid:=CASE WHEN ent='unidade' THEN eid ELSE (n->>'unidade_id')::uuid END;
titulo:=coalesce(n->>'nome',(SELECT nome FROM public.paineis WHERE user_id=eid),'Conta');
evento_nome:=CASE WHEN TG_OP='INSERT' THEN 'Criação' WHEN TG_OP='DELETE' THEN 'Vínculo removido' WHEN n->>'encerrado_em' IS NOT NULL AND o->>'encerrado_em' IS NULL THEN 'Encerramento' ELSE 'Alteração' END;
IF ent='integrante' AND TG_OP='UPDATE' AND n->>'unidade_id' IS NOT DISTINCT FROM o->>'unidade_id' THEN RETURN NEW; END IF;
INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,autor_id,detalhes) VALUES(ent,eid,uid,evento_nome,titulo,auth.uid(),jsonb_build_object('anterior',o,'atual',n));
IF TG_OP='UPDATE' AND uid IS DISTINCT FROM (o->>'unidade_id')::uuid AND o->>'unidade_id' IS NOT NULL AND ent<>'unidade' THEN
INSERT INTO public.historico_institucional(entidade,entidade_id,unidade_id,evento,nome,autor_id,detalhes) VALUES(ent,eid,(o->>'unidade_id')::uuid,'Saída da unidade',titulo,auth.uid(),jsonb_build_object('unidade_destino',uid));
END IF;
IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.auditar_institucional() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER unidades_historico AFTER INSERT OR UPDATE ON public.unidades FOR EACH ROW EXECUTE FUNCTION public.auditar_institucional();
CREATE TRIGGER paineis_historico AFTER INSERT OR UPDATE ON public.paineis FOR EACH ROW EXECUTE FUNCTION public.auditar_institucional();
CREATE TRIGGER vinculos_historico AFTER INSERT OR UPDATE OR DELETE ON public.usuario_unidades FOR EACH ROW EXECUTE FUNCTION public.auditar_institucional();
CREATE TRIGGER integrantes_vinculos_historico AFTER INSERT OR UPDATE ON public.integrantes FOR EACH ROW EXECUTE FUNCTION public.auditar_institucional();
CREATE FUNCTION public.encerrar_cadastro(_tipo text,_id uuid,_motivo text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
IF NOT public.has_role(auth.uid(),'admin') OR NOT public.conta_ativa(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito.'; END IF;
IF length(trim(_motivo))<3 OR length(_motivo)>500 THEN RAISE EXCEPTION 'Selecione um motivo válido.'; END IF;
IF _tipo='unidade' THEN
PERFORM 1 FROM public.unidades WHERE id=_id AND encerrado_em IS NULL FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Unidade inexistente ou já encerrada.'; END IF;
IF EXISTS(SELECT 1 FROM public.unidades WHERE pai_id=_id AND encerrado_em IS NULL) THEN RAISE EXCEPTION 'Encerre primeiro as subunidades.'; END IF;
UPDATE public.unidades SET ativa=false,pode_emitir=false,pode_receber=false,encerrado_em=now(),motivo_encerramento=trim(_motivo) WHERE id=_id;
ELSIF _tipo='conta' THEN
IF _id=auth.uid() THEN RAISE EXCEPTION 'Você não pode encerrar a própria conta.'; END IF;
PERFORM 1 FROM public.paineis WHERE user_id=_id AND encerrado_em IS NULL FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Painel inexistente ou já encerrado.'; END IF;
UPDATE public.paineis SET ativo=false,pode_emitir=false,pode_assinar=false,pode_comentar=false,admin_unidade=false,pode_criar_usuarios_unidade=false,encerrado_em=now(),motivo_encerramento=trim(_motivo) WHERE user_id=_id;
DELETE FROM public.user_roles WHERE user_id=_id;
ELSE RAISE EXCEPTION 'Tipo inválido.'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.encerrar_cadastro(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.encerrar_cadastro(text,uuid,text) TO authenticated;