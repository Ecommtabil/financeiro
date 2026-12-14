CREATE TABLE public.provisoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  tipo text NOT NULL,
  descricao text NOT NULL DEFAULT '',
  processo text,
  inicio text,
  fim text,
  valor numeric NOT NULL DEFAULT 0,
  valor_terceiro numeric NOT NULL DEFAULT 0,
  comissionado text,
  percentual numeric,
  ferias boolean NOT NULL DEFAULT true,
  decimo boolean NOT NULL DEFAULT true,
  fgts boolean NOT NULL DEFAULT true,
  valor_ferias numeric,
  valor_decimo numeric,
  valor_fgts numeric,
  origem text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.provisoes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.provisoes TO authenticated;
CREATE POLICY dono ON public.provisoes FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE INDEX provisoes_user_tipo_idx ON public.provisoes (user_id, tipo, created_at);