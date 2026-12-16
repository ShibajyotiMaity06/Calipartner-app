// Stand-ins for Supabase-managed roles and authentication in isolated test databases.
export const testRoles = `create role anon; create role authenticated; create role service_role bypassrls;`;
export const testAuthSchema = `create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb,created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
create publication supabase_realtime;
grant usage on schema auth,public to anon,authenticated,service_role;
alter default privileges in schema public grant all on tables to authenticated,service_role;
alter default privileges in schema public grant all on sequences to authenticated,service_role;`;
