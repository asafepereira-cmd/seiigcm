CREATE OR REPLACE FUNCTION public.gestor_unidade_atual(_unidade uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH RECURSIVE cadeia AS (
    SELECT id, pai_id FROM public.unidades WHERE id = _unidade
    UNION ALL
    SELECT u.id, u.pai_id FROM public.unidades u JOIN cadeia c ON u.id = c.pai_id
  )
  SELECT _unidade IS NOT NULL AND auth.uid() IS NOT NULL AND public.conta_ativa(auth.uid()) AND (
    EXISTS (SELECT 1 FROM cadeia c JOIN public.usuario_unidades uu ON uu.unidade_id = c.id WHERE uu.user_id = auth.uid() AND uu.admin_unidade)
    OR EXISTS (SELECT 1 FROM cadeia c JOIN public.paineis p ON p.unidade_id = c.id WHERE p.user_id = auth.uid() AND p.admin_unidade)
  );
$$;
REVOKE ALL ON FUNCTION public.gestor_unidade_atual(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestor_unidade_atual(uuid) TO authenticated, service_role;

CREATE POLICY "Gestores de unidade consultam integrantes" ON public.integrantes FOR SELECT TO authenticated
USING ((select public.gestor_unidade_atual(unidade_id)));
CREATE POLICY "Gestores de unidade cadastram integrantes" ON public.integrantes FOR INSERT TO authenticated
WITH CHECK ((select public.gestor_unidade_atual(unidade_id)) AND criado_por = (select auth.uid()));
CREATE POLICY "Gestores de unidade alteram integrantes" ON public.integrantes FOR UPDATE TO authenticated
USING ((select public.gestor_unidade_atual(unidade_id))) WITH CHECK ((select public.gestor_unidade_atual(unidade_id)));
CREATE POLICY "Gestores de unidade excluem integrantes" ON public.integrantes FOR DELETE TO authenticated
USING ((select public.gestor_unidade_atual(unidade_id)));

CREATE POLICY "Gestores de unidade consultam anexos" ON public.integrante_anexos FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));
CREATE POLICY "Gestores de unidade criam anexos" ON public.integrante_anexos FOR INSERT TO authenticated
WITH CHECK (criado_por = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));
CREATE POLICY "Gestores de unidade excluem anexos" ON public.integrante_anexos FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));

CREATE POLICY "Gestores de unidade consultam ocorrencias" ON public.integrante_ocorrencias FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));
CREATE POLICY "Gestores de unidade criam ocorrencias" ON public.integrante_ocorrencias FOR INSERT TO authenticated
WITH CHECK (criado_por = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));
CREATE POLICY "Gestores de unidade excluem ocorrencias" ON public.integrante_ocorrencias FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));

CREATE POLICY "Gestores de unidade consultam minutas" ON public.minutas_fisicas FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));
CREATE POLICY "Gestores de unidade excluem minutas" ON public.minutas_fisicas FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.integrantes i WHERE i.id = integrante_id AND public.gestor_unidade_atual(i.unidade_id)));

CREATE TABLE public.modelos_minuta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero integer NOT NULL UNIQUE CHECK (numero BETWEEN 1 AND 999),
  titulo text NOT NULL CHECK (char_length(titulo) BETWEEN 2 AND 200),
  campos jsonb NOT NULL DEFAULT '[]'::jsonb,
  texto text NOT NULL DEFAULT '' CHECK (char_length(texto) <= 60000),
  configuracao jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.modelos_minuta TO authenticated;
GRANT ALL ON public.modelos_minuta TO service_role;
ALTER TABLE public.modelos_minuta ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Usuarios consultam modelos de minuta" ON public.modelos_minuta FOR SELECT TO authenticated USING (true);
CREATE POLICY "Administradores criam modelos de minuta" ON public.modelos_minuta FOR INSERT TO authenticated
WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND criado_por = (select auth.uid()));
CREATE POLICY "Administradores alteram modelos de minuta" ON public.modelos_minuta FOR UPDATE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Administradores excluem modelos de minuta" ON public.modelos_minuta FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')));

INSERT INTO public.modelos_minuta (numero, titulo, campos, texto, configuracao, criado_por)
SELECT m.numero, m.titulo, m.campos::jsonb, m.texto,
  '{"espacamento":1.15,"alinhamento":"justify","assinaturas":[{"nome":"{{nome}}","funcao":"{{funcao}}"},{"nome":"ASAFE PEREIRA DA SILVA FELIX","funcao":"Coordenador de Comunicação e Mídia - CEM XXXIII"}]}'::jsonb,
  a.user_id
FROM (SELECT ur.user_id FROM public.user_roles ur JOIN auth.users u ON u.id = ur.user_id
      WHERE ur.role = 'admin' AND u.email NOT LIKE '%@example.com' ORDER BY u.created_at LIMIT 1) a
CROSS JOIN (VALUES
  (1, 'TERMO DE COMPROMISSO E INTEGRAÇÃO - PROJETO CEMXXXIII NA MÍDIA',
   '[{"chave":"nome","rotulo":"Nome completo","tipo":"texto"},{"chave":"cpf","rotulo":"CPF","tipo":"texto"},{"chave":"funcao","rotulo":"Função / Atividade","tipo":"texto"},{"chave":"unidade","rotulo":"Unidade","tipo":"texto"}]',
   $t$Nome: {{nome}}
CPF: {{cpf}}
Função/Atividade: {{funcao}}
Unidade: {{unidade}}

Pelo presente termo, a pessoa identificada acima declara seu interesse e compromisso com a integração ao PROJETO CEMXXXIII NA MÍDIA, desenvolvido no Colégio Estadual Militarizado Fernando Grangeiro de Menezes.

1. DO COMPROMISSO. Comprometo-me a participar das atividades do projeto com responsabilidade, assiduidade, respeito às orientações institucionais e zelo pelo patrimônio e pela imagem da unidade escolar.

2. DA INTEGRAÇÃO. Comprometo-me a colaborar com a equipe, cumprir os combinados de cada atividade e comunicar previamente eventuais impedimentos.

3. DA CONDUTA. Declaro estar ciente de que a participação poderá ser revista em caso de descumprimento das orientações ou de conduta incompatível com os princípios do projeto.

4. DA VIGÊNCIA. Este compromisso passa a valer na data da assinatura e permanecerá vigente enquanto durar o vínculo com o projeto.

Por estar ciente e de acordo com as condições deste termo, assino a presente minuta em duas vias de igual teor.$t$),
  (2, 'TERMO DE CREDENCIAMENTO DE EMPRESA, PRESTADOR DE SERVIÇO, E ENTRE OUTROS',
   '[{"chave":"nome","rotulo":"Nome / Razão social","tipo":"texto"},{"chave":"cpf","rotulo":"CPF / CNPJ","tipo":"texto"},{"chave":"funcao","rotulo":"Função / Atividade","tipo":"texto"},{"chave":"responsavel","rotulo":"Responsável legal","tipo":"texto"},{"chave":"objeto","rotulo":"Objeto do credenciamento","tipo":"textoLongo"},{"chave":"vigencia","rotulo":"Vigência","tipo":"texto"}]',
   $t$Nome/Razão social: {{nome}}
CPF/CNPJ: {{cpf}}
Função/Atividade: {{funcao}}
Responsável legal: {{responsavel}}
Objeto do credenciamento: {{objeto}}

Pelo presente termo, a parte acima identificada solicita seu credenciamento junto ao Colégio Estadual Militarizado Fernando Grangeiro de Menezes para a finalidade descrita neste instrumento.

1. DAS INFORMAÇÕES. Declaro que os dados e documentos apresentados são verdadeiros, completos e podem ser verificados pela unidade escolar.

2. DO CREDENCIAMENTO. O credenciamento não gera obrigação de contratação, exclusividade, remuneração ou garantia de participação em atividades, estando sujeito à análise e às autorizações cabíveis.

3. DAS OBRIGAÇÕES. Comprometo-me a manter os dados atualizados, observar as normas da unidade e apresentar os documentos complementares quando solicitados.

4. DA VIGÊNCIA. {{vigencia}}

Por estar ciente e de acordo com as condições deste termo, assino a presente minuta em duas vias de igual teor.$t$),
  (3, 'TERMO DE VOLUNTARIADO EM AÇÃO/EVENTO',
   '[{"chave":"nome","rotulo":"Nome completo","tipo":"texto"},{"chave":"cpf","rotulo":"CPF","tipo":"texto"},{"chave":"funcao","rotulo":"Função / Atividade","tipo":"texto"},{"chave":"evento","rotulo":"Ação / Evento","tipo":"texto"},{"chave":"local","rotulo":"Local","tipo":"texto"},{"chave":"periodo","rotulo":"Período","tipo":"texto"}]',
   $t$Nome: {{nome}}
CPF: {{cpf}}
Função/Atividade: {{funcao}}
Ação/Evento: {{evento}}
Local: {{local}}
Período: {{periodo}}

Pelo presente termo, a pessoa acima identificada declara sua disponibilidade para atuar voluntariamente na ação ou evento indicado, por livre e espontânea vontade.

1. DA ATUAÇÃO. O voluntário realizará as atividades combinadas com a equipe responsável, observando as orientações de organização, segurança e convivência.

2. DA NATUREZA DO VÍNCULO. A atuação voluntária não gera vínculo empregatício, obrigação remuneratória ou promessa de contratação.

3. DA RESPONSABILIDADE. O voluntário comunicará impedimentos e zelará pelos materiais, espaços e pessoas envolvidos na atividade.

4. DO ENCERRAMENTO. O presente termo permanece vigente durante a ação ou evento informado, podendo a participação ser interrompida por qualquer das partes.

Por estar ciente e de acordo com as condições deste termo, assino a presente minuta em duas vias de igual teor.$t$)
) AS m(numero, titulo, campos, texto);