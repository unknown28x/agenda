-- Toutes les 5 minutes, le serveur regarde s'il y a un rappel à envoyer. __ADRESSE__ = adresse du projet, à remplacer avant de lancer.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('rappels', '*/5 * * * *', $$
  select net.http_post(url := '__ADRESSE__/functions/v1/rappels', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-minuterie', (select valeur from public.serveur where nom = 'minuterie')))
$$);
select cron.schedule('menage', '20 3 * * *', $$ delete from public.envois where le < now() - interval '15 days' $$);
