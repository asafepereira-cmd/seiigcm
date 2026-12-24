ALTER TABLE public.contas_hubstudio ADD COLUMN seii_user_id uuid;
CREATE UNIQUE INDEX contas_hubstudio_seii_user_id_key ON public.contas_hubstudio (seii_user_id) WHERE seii_user_id IS NOT NULL;
COMMENT ON COLUMN public.contas_hubstudio.seii_user_id IS 'Conta do SEII cujo e-mail e senha valem para o Hub Studio; nulo quando a conta tem senha própria.';