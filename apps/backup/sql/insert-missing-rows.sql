-- The production restore: adds to production the rows of the backup that production lacks.
-- It never updates, deletes or truncates. ON CONFLICT DO NOTHING keeps every row production has, and
-- nothing is deleted, so the RESTRICT references of lote_categoria_manual stay valid.
-- The script opens and commits its own transaction, so a stop rolls back every insert. Run it without
-- psql -1, from the folder with the CSV files written by export-collection.sql:
--   psql -X -v ON_ERROR_STOP=1 -f insert-missing-rows.sql
-- The runbook is docs/how-to/restaurar-a-copia-de-seguranca.md.

BEGIN;

-- Staging copies, without constraints, so that each table loads as one COPY.
CREATE TEMP TABLE staging_entidade_adjudicante (LIKE public.entidade_adjudicante);
CREATE TEMP TABLE staging_entidade_designacao (LIKE public.entidade_designacao);
CREATE TEMP TABLE staging_concurso (LIKE public.concurso);
CREATE TEMP TABLE staging_anuncio (LIKE public.anuncio);
CREATE TEMP TABLE staging_lote (LIKE public.lote);
CREATE TEMP TABLE staging_recolha (LIKE public.recolha);
CREATE TEMP TABLE staging_recolha_item (LIKE public.recolha_item);

\copy staging_entidade_adjudicante FROM 'entidade_adjudicante.csv' CSV HEADER
\copy staging_entidade_designacao FROM 'entidade_designacao.csv' CSV HEADER
\copy staging_concurso FROM 'concurso.csv' CSV HEADER
\copy staging_anuncio FROM 'anuncio.csv' CSV HEADER
\copy staging_lote FROM 'lote.csv' CSV HEADER
\copy staging_recolha FROM 'recolha.csv' CSV HEADER
\copy staging_recolha_item FROM 'recolha_item.csv' CSV HEADER

-- Foreign-key order: parents first. Each table is one statement, so anuncio's self-reference
-- (alters_anuncio_id) finds its target in the same statement, whatever the file's row order.
INSERT INTO public.entidade_adjudicante SELECT * FROM staging_entidade_adjudicante ON CONFLICT DO NOTHING;
INSERT INTO public.entidade_designacao SELECT * FROM staging_entidade_designacao ON CONFLICT DO NOTHING;
INSERT INTO public.concurso SELECT * FROM staging_concurso ON CONFLICT DO NOTHING;
INSERT INTO public.anuncio SELECT * FROM staging_anuncio ON CONFLICT DO NOTHING;
INSERT INTO public.lote SELECT * FROM staging_lote ON CONFLICT DO NOTHING;
INSERT INTO public.recolha SELECT * FROM staging_recolha ON CONFLICT DO NOTHING;
INSERT INTO public.recolha_item SELECT * FROM staging_recolha_item ON CONFLICT DO NOTHING;

-- ON CONFLICT DO NOTHING also skips a row that clashes on another unique key (such as lote's
-- concurso_id and numero). Such a row is not in production under its key, so the restore stops here,
-- and the transaction rolls back: nothing is inserted.
DO $$
DECLARE
  missing bigint;
BEGIN
  SELECT
    (SELECT count(*) FROM staging_entidade_adjudicante s
      WHERE NOT EXISTS (SELECT 1 FROM public.entidade_adjudicante p WHERE p.id = s.id))
    + (SELECT count(*) FROM staging_entidade_designacao s
      WHERE NOT EXISTS (SELECT 1 FROM public.entidade_designacao p
        WHERE p.entidade_id = s.entidade_id AND p.designacao = s.designacao))
    + (SELECT count(*) FROM staging_concurso s
      WHERE NOT EXISTS (SELECT 1 FROM public.concurso p WHERE p.id = s.id))
    + (SELECT count(*) FROM staging_anuncio s
      WHERE NOT EXISTS (SELECT 1 FROM public.anuncio p WHERE p.id = s.id))
    + (SELECT count(*) FROM staging_lote s
      WHERE NOT EXISTS (SELECT 1 FROM public.lote p WHERE p.id = s.id))
    + (SELECT count(*) FROM staging_recolha s
      WHERE NOT EXISTS (SELECT 1 FROM public.recolha p WHERE p.publication_date = s.publication_date))
    + (SELECT count(*) FROM staging_recolha_item s
      WHERE NOT EXISTS (SELECT 1 FROM public.recolha_item p
        WHERE p.fonte = s.fonte AND p.identificacao = s.identificacao))
  INTO missing;

  IF missing > 0 THEN
    RAISE EXCEPTION 'The restore stops: % dumped rows have no row with their key in production. Nothing was inserted.', missing;
  END IF;
END $$;

COMMIT;
