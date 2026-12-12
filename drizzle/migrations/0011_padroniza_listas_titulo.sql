CREATE OR REPLACE FUNCTION public.titulo_caso(t text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT initcap(regexp_replace(btrim(t), '\s+', ' ', 'g'))
$$;

CREATE OR REPLACE FUNCTION public.tg_titulo_saidas() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.categoria := public.titulo_caso(NEW.categoria);
  NEW.pgto := public.titulo_caso(NEW.pgto);
  NEW.banco := public.titulo_caso(NEW.banco);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_titulo_entradas() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.carteira := public.titulo_caso(NEW.carteira);
  NEW.grupo := public.titulo_caso(NEW.grupo);
  NEW.setor := public.titulo_caso(NEW.setor);
  NEW.regime := public.titulo_caso(NEW.regime);
  NEW.banco := public.titulo_caso(NEW.banco);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_titulo_banco() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.banco := public.titulo_caso(NEW.banco);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_titulo_carteira() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.classe := public.titulo_caso(NEW.classe);
  NEW.subcategoria := public.titulo_caso(NEW.subcategoria);
  NEW.instituicao := public.titulo_caso(NEW.instituicao);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_titulo_investimentos() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.tipo := public.titulo_caso(NEW.tipo);
  NEW.instituicao := public.titulo_caso(NEW.instituicao);
  RETURN NEW;
END $$;

CREATE TRIGGER titulo_saidas BEFORE INSERT OR UPDATE ON public.saidas FOR EACH ROW EXECUTE FUNCTION public.tg_titulo_saidas();
CREATE TRIGGER titulo_entradas BEFORE INSERT OR UPDATE ON public.entradas FOR EACH ROW EXECUTE FUNCTION public.tg_titulo_entradas();
CREATE TRIGGER titulo_entradas_pessoais BEFORE INSERT OR UPDATE ON public.entradas_pessoais FOR EACH ROW EXECUTE FUNCTION public.tg_titulo_banco();
CREATE TRIGGER titulo_baixas BEFORE INSERT OR UPDATE ON public.baixas FOR EACH ROW EXECUTE FUNCTION public.tg_titulo_banco();
CREATE TRIGGER titulo_saldos BEFORE INSERT OR UPDATE ON public.saldos FOR EACH ROW EXECUTE FUNCTION public.tg_titulo_banco();
CREATE TRIGGER titulo_carteira BEFORE INSERT OR UPDATE ON public.carteira FOR EACH ROW EXECUTE FUNCTION public.tg_titulo_carteira();
CREATE TRIGGER titulo_investimentos BEFORE INSERT OR UPDATE ON public.investimentos FOR EACH ROW EXECUTE FUNCTION public.tg_titulo_investimentos();

UPDATE public.saidas SET categoria = categoria WHERE categoria IS NOT NULL OR pgto IS NOT NULL OR banco IS NOT NULL;
UPDATE public.entradas SET carteira = carteira WHERE id IS NOT NULL;
UPDATE public.entradas_pessoais SET banco = banco WHERE banco IS NOT NULL;
UPDATE public.baixas SET banco = banco WHERE banco IS NOT NULL;
UPDATE public.saldos SET banco = banco WHERE banco IS NOT NULL;
UPDATE public.carteira SET classe = classe WHERE id IS NOT NULL;
UPDATE public.investimentos SET tipo = tipo WHERE id IS NOT NULL;