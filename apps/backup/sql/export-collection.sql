-- Writes the seven collection tables of a restored scratch database to CSV files in the current folder.
-- Run it with psql in the folder that receives the files; the runbook is docs/how-to/restaurar-a-copia-de-seguranca.md.
\copy public.entidade_adjudicante TO 'entidade_adjudicante.csv' CSV HEADER
\copy public.entidade_designacao TO 'entidade_designacao.csv' CSV HEADER
\copy public.concurso TO 'concurso.csv' CSV HEADER
\copy public.anuncio TO 'anuncio.csv' CSV HEADER
\copy public.lote TO 'lote.csv' CSV HEADER
\copy public.recolha TO 'recolha.csv' CSV HEADER
\copy public.recolha_item TO 'recolha_item.csv' CSV HEADER
