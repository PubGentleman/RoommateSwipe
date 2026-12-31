-- Local test fixture based on production policies captured Dec 31, 2026.
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select current_setting('request.jwt.claim.role', true)
$$;
do $$ begin
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
end $$;
grant usage on schema auth, public to authenticated, anon;
create table public.preformed_groups(id uuid primary key, group_lead_id uuid);
create table public.preformed_group_members(preformed_group_id uuid references public.preformed_groups(id), user_id uuid, status text);
create table public.matches(id uuid primary key, user_id_1 uuid, user_id_2 uuid);
create table public.messages(id uuid primary key, match_id uuid references public.matches(id));
create table public.message_reactions(id uuid primary key default gen_random_uuid(), message_id uuid references public.messages(id), user_id uuid not null, emoji text not null, unique(message_id,user_id,emoji));
create table public.group_listing_likes(id uuid primary key default gen_random_uuid(), group_id uuid references public.preformed_groups(id), listing_id uuid, user_id uuid, unique(group_id,listing_id,user_id));
create table public.group_shortlist(id uuid primary key default gen_random_uuid(), preformed_group_id uuid references public.preformed_groups(id), listing_id uuid, added_by uuid, notes text, vote_count int default 0, unique(preformed_group_id,listing_id));
grant select,insert,update,delete on all tables in schema public to authenticated;

create function public.is_shortlist_item_member(p_shortlist_item_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
 SELECT EXISTS (
   SELECT 1 FROM public.group_shortlist gs
   JOIN public.preformed_groups pg ON pg.id = gs.preformed_group_id
   WHERE gs.id = p_shortlist_item_id AND (
     pg.group_lead_id = auth.uid() OR EXISTS (
       SELECT 1 FROM public.preformed_group_members pgm
       WHERE pgm.preformed_group_id = pg.id AND pgm.user_id = auth.uid() AND pgm.status = 'joined'
     )
   )
 );
$$;
alter table public.message_reactions enable row level security;
create policy "Users can add reactions" on public.message_reactions for insert to public with check (auth.uid() = user_id);
create policy "Users can remove own reactions" on public.message_reactions for delete to public using (auth.uid() = user_id);
create policy "Users can view reactions in their conversations" on public.message_reactions for select to public using (EXISTS ( SELECT 1
   FROM (messages m
     JOIN matches mt ON ((m.match_id = mt.id)))
  WHERE ((m.id = message_reactions.message_id) AND ((mt.user_id_1 = auth.uid()) OR (mt.user_id_2 = auth.uid())))));
alter table public.group_listing_likes enable row level security;
create policy "Authenticated users can insert likes" on public.group_listing_likes for insert to public with check ((user_id = auth.uid()) AND (group_id IN ( SELECT preformed_group_members.preformed_group_id
   FROM preformed_group_members
  WHERE ((preformed_group_members.user_id = auth.uid()) AND (preformed_group_members.status = 'joined'::text)))));
create policy "Group members can view likes" on public.group_listing_likes for select to public using ((user_id = auth.uid()) OR (group_id IN ( SELECT preformed_group_members.preformed_group_id
   FROM preformed_group_members
  WHERE ((preformed_group_members.user_id = auth.uid()) AND (preformed_group_members.status = 'joined'::text)))));
create policy "Users can delete own likes" on public.group_listing_likes for delete to public using (user_id = auth.uid());
alter table public.group_shortlist enable row level security;
create policy "group_shortlist_select_members" on public.group_shortlist for select to public using ((preformed_group_id IN ( SELECT preformed_group_members.preformed_group_id
   FROM preformed_group_members
  WHERE (preformed_group_members.user_id = auth.uid()))) OR (preformed_group_id IN ( SELECT preformed_groups.id
   FROM preformed_groups
  WHERE (preformed_groups.group_lead_id = auth.uid()))) OR (auth.role() = 'service_role'::text));
create policy "shortlist_delete" on public.group_shortlist for delete to public using ((auth.uid() = added_by) OR (auth.uid() IN ( SELECT preformed_groups.group_lead_id
   FROM preformed_groups
  WHERE (preformed_groups.id = group_shortlist.preformed_group_id))));
create policy "shortlist_insert" on public.group_shortlist for insert to public with check ((auth.uid() IN ( SELECT pgm.user_id
   FROM preformed_group_members pgm
  WHERE ((pgm.preformed_group_id = group_shortlist.preformed_group_id) AND (pgm.status = 'joined'::text)))) OR (auth.uid() IN ( SELECT preformed_groups.group_lead_id
   FROM preformed_groups
  WHERE (preformed_groups.id = group_shortlist.preformed_group_id))));
create policy "shortlist_select" on public.group_shortlist for select to public using (is_shortlist_item_member(id));

insert into public.preformed_groups values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000004');
insert into public.preformed_group_members values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','joined'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','invited'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000004','joined');
insert into public.matches values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002');
insert into public.messages values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001');
