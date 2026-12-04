-- Schedules daily 09:00 UTC invocation of cron-room-maintenance using Vault + pg_cron + pg_net.
-- Runs cleanly in portable local test databases where pg_cron/pg_net/vault are absent.

create or replace function public.configure_room_maintenance_cron(
  p_worker_url text,
  p_cron_secret text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if p_worker_url is null
     or p_worker_url !~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/cron-room-maintenance$'
     or p_cron_secret is null
     or length(p_cron_secret) not between 32 and 256 then
    raise exception 'INVALID_CRON_CONFIGURATION';
  end if;

  if to_regclass('vault.secrets') is null then
    raise exception 'CRON_VAULT_UNAVAILABLE';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('calipartner-room-maintenance-cron', 0));

  select id into v_id from vault.secrets where name = 'calipartner_room_maintenance_url';
  if v_id is null then
    perform vault.create_secret(p_worker_url, 'calipartner_room_maintenance_url', 'Room maintenance Edge Function URL');
  else
    perform vault.update_secret(v_id, p_worker_url, 'calipartner_room_maintenance_url', 'Room maintenance Edge Function URL');
  end if;

  select id into v_id from vault.secrets where name = 'calipartner_room_maintenance_secret';
  if v_id is null then
    perform vault.create_secret(p_cron_secret, 'calipartner_room_maintenance_secret', 'Room maintenance CRON_SECRET');
  else
    perform vault.update_secret(v_id, p_cron_secret, 'calipartner_room_maintenance_secret', 'Room maintenance CRON_SECRET');
  end if;
end;
$$;

revoke all on function public.configure_room_maintenance_cron(text, text) from public, anon, authenticated;
grant execute on function public.configure_room_maintenance_cron(text, text) to service_role;

create or replace function public.run_room_maintenance_cron()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_url text;
  v_secret text;
  v_request bigint;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'calipartner_room_maintenance_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'calipartner_room_maintenance_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;

  select net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  ) into v_request;

  return v_request;
end;
$$;

revoke all on function public.run_room_maintenance_cron() from public, anon, authenticated;
grant execute on function public.run_room_maintenance_cron() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and to_regnamespace('net') is not null then
    perform cron.schedule(
      'cron_room_maintenance_daily',
      '0 9 * * *',
      'select public.run_room_maintenance_cron();'
    );
  end if;
end
$$;
