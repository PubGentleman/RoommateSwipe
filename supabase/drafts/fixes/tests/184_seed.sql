\set ON_ERROR_STOP 1
alter table users add column if not exists avatar_url text;
create table if not exists public.profiles (user_id uuid primary key);
alter table profiles add column if not exists photos text[];
insert into users (id, role) values ('00000000-0000-0000-0000-0000000000c1','renter'),('00000000-0000-0000-0000-0000000000c2','host'),('00000000-0000-0000-0000-0000000000c3','renter');
update users set avatar_url='https://keep/me.jpg' where id='00000000-0000-0000-0000-0000000000c2';
insert into profiles (user_id, photos) values ('00000000-0000-0000-0000-0000000000c1', array['https://x/p1.jpg']),('00000000-0000-0000-0000-0000000000c2', array['https://x/p2.jpg']),('00000000-0000-0000-0000-0000000000c3', array['file:///a.jpg']);
