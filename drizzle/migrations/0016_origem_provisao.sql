ALTER TABLE public.saidas DROP CONSTRAINT saidas_origem_check;
ALTER TABLE public.saidas ADD CONSTRAINT saidas_origem_check CHECK (origem IN ('manual','import','provisao') OR origem LIKE 'fatura:%' OR origem LIKE 'fatura-consol:%');
ALTER TABLE public.entradas DROP CONSTRAINT entradas_origem_check;
ALTER TABLE public.entradas ADD CONSTRAINT entradas_origem_check CHECK (origem IN ('manual','import','provisao'));