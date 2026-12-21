CREATE TABLE public.contas_hubstudio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (char_length(nome) BETWEEN 3 AND 200),
  funcao text NOT NULL CHECK (char_length(funcao) BETWEEN 2 AND 200),
  atribuicao text NOT NULL CHECK (atribuicao IN ('solicitacoes', 'solicitacoes_noticias')),
  email text NOT NULL CHECK (email = lower(email) AND char_length(email) <= 255),
  senha_hash text NOT NULL,
  senha_salt text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX contas_hubstudio_email_idx ON public.contas_hubstudio (email);
GRANT ALL ON public.contas_hubstudio TO service_role;
ALTER TABLE public.contas_hubstudio ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.contas_hubstudio IS 'Contas de acesso ao Hub Studio, geridas pelo administrador do SEII. Sem políticas: acesso somente pelo servidor.';