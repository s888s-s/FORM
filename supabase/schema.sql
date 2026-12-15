-- Initial cloud document store. Logical profile/plans/programmes/goals/draft/history
-- remain separate fields; one transaction prevents partial session/goal saves.
create table if not exists public.forma_workspaces (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0 check (revision>=0), last_mutation uuid,
 payload jsonb not null check (jsonb_typeof(payload)='object' and jsonb_typeof(payload->'fitness')='object' and jsonb_typeof(payload->'history')='array' and octet_length(payload::text)<10485760),
 updated_at timestamptz not null default now()
);
alter table public.forma_workspaces enable row level security;
-- Older CHECK constraints allowed SQL NULL when a required JSON key was missing.
do $$ begin if not exists(select 1 from pg_constraint where conrelid='public.forma_workspaces'::regclass and conname='forma_payload_complete') then
alter table public.forma_workspaces add constraint forma_payload_complete check (jsonb_typeof(payload->'fitness') is not distinct from 'object' and jsonb_typeof(payload->'history') is not distinct from 'array') not valid;
end if; end $$;
alter table public.forma_workspaces validate constraint forma_payload_complete;
revoke all on public.forma_workspaces from anon;
grant select,insert,update,delete on public.forma_workspaces to authenticated;
do $$ begin if not exists(select 1 from pg_policies where schemaname='public' and tablename='forma_workspaces' and policyname='forma_owner') then
create policy forma_owner on public.forma_workspaces for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
end if; end $$;
create or replace function public.forma_save_workspace(expected_revision bigint,mutation uuid,body jsonb) returns bigint
language plpgsql security invoker set search_path='' as $$
declare current_row public.forma_workspaces; result bigint;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if mutation is null or expected_revision is null or expected_revision<0 then raise exception 'Invalid mutation' using errcode='22023'; end if;
 if body is null or jsonb_typeof(body) is distinct from 'object' or jsonb_typeof(body->'fitness') is distinct from 'object' or jsonb_typeof(body->'history') is distinct from 'array' then raise exception 'Invalid workspace document' using errcode='22023'; end if;
 insert into public.forma_workspaces(user_id,payload) values(auth.uid(),body) on conflict(user_id) do nothing;
 select * into current_row from public.forma_workspaces where user_id=auth.uid() for update;
 if current_row.last_mutation=mutation then return current_row.revision; end if;
 if current_row.revision<>expected_revision then raise exception 'Workspace changed in another session' using errcode='40001'; end if;
 update public.forma_workspaces set payload=body,revision=revision+1,last_mutation=mutation,updated_at=now() where user_id=auth.uid() returning revision into result;
 return result;
end $$;
revoke all on function public.forma_save_workspace(bigint,uuid,jsonb) from public,anon;
grant execute on function public.forma_save_workspace(bigint,uuid,jsonb) to authenticated;
