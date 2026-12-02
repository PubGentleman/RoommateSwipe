-- 16_display_name.test_always_aborts.sql
-- Tests ONLY the compute_display_name() logic as a pg_temp function with 16 vectors, then RAISEs EXCEPTION (always aborts, zero persistent writes).
-- Result when run Dec 2 2026: all 16 vectors matched the TypeScript computeDisplayName (see tests/displayName.test.ts).
-- The real public.users trigger, backfill and grant were NOT exercised.

do $o$
declare out text := '';
        r record;
begin
  execute $d$create or replace function pg_temp.compute_display_name(p_first text, p_last text, p_full text)
returns text
language sql
immutable
set search_path to ''
as $f$
  with n as (
    select nullif(btrim(regexp_replace(coalesce(p_full, ''), '\s+', ' ', 'g')), '') as full_clean,
           nullif(btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g')), '') as first_clean,
           nullif(btrim(regexp_replace(coalesce(p_last, ''), '\s+', ' ', 'g')), '') as last_clean
  ), p as (
    select coalesce(first_clean, split_part(full_clean, ' ', 1)) as f,
           coalesce(last_clean, case when position(' ' in full_clean) > 0 then regexp_replace(full_clean, '^.*\s', '') end) as l
    from n
  )
  select case
           when nullif(f, '') is null then null
           when nullif(l, '') is null then f
           else f || ' ' || upper(left(l, 1)) || '.'
         end
  from p;
$f$;$d$;
  for r in select * from (values
(0,'Jane','Doe',null),
(1,'jane','doe','Jane Doe'),
(2,null,null,'Jane Doe'),
(3,'Jane',null,'Jane Marie Doe'),
(4,'Jane','','Jane'),
(5,null,null,'Madonna'),
(6,null,null,null),
(7,'  Ana  ','  de la Cruz ',null),
(8,'Zoë','östberg',null),
(9,'李','小龍',null),
(10,'Jane',null,null),
(11,'','','  '),
(12,null,'Doe',null),
(13,null,null,'Mary Ann Smith-Jones'),
(14,'Jo','d''Arc',null),
(15,'Al','3rd',null)
  ) as v(i,a,b,c) order by i loop
    out := out || E'\n' || r.i || '=' || coalesce(pg_temp.compute_display_name(r.a,r.b,r.c), '<null>');
  end loop;
  raise exception E'ALWAYS-ABORTS RESULTS:%', out;
end
$o$;