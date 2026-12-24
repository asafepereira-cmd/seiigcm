-- O código do link de assinatura deixa de ser legível pelas contas; só o servidor o entrega a quem tem direito.
REVOKE SELECT ON public.solicitacoes_assinatura FROM anon, authenticated;
GRANT SELECT (id, documento_id, gestora, decisao, observacoes, assinado_em, created_at, signatario_nome, signatario_funcao, termo, aberto_em, em_analise_em, versao, finalidade)
  ON public.solicitacoes_assinatura TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.solicitacoes_assinatura FROM anon;

-- Um anexo só pode apontar para um arquivo guardado na pasta do próprio integrante.
ALTER TABLE public.integrante_anexos ADD CONSTRAINT integrante_anexos_caminho_do_integrante
  CHECK (caminho ~* ('^' || integrante_id::text || '/[a-f0-9-]+\.(pdf|jpe?g|png)$'));