ALTER TABLE public.documentos DISABLE TRIGGER proteger_documento_emissor;

UPDATE public.documentos
SET dados = jsonb_set(dados, '{sigla}', '"CEMXXXIII/GCM/CCM"'::jsonb, false)
WHERE dados->>'sigla' = 'CEMXXXIII/CCM';

ALTER TABLE public.documentos ENABLE TRIGGER proteger_documento_emissor;

UPDATE public.documento_versoes
SET dados = jsonb_set(dados, '{sigla}', '"CEMXXXIII/GCM/CCM"'::jsonb, false)
WHERE dados->>'sigla' = 'CEMXXXIII/CCM';