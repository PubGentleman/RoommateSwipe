-- Rollback for DRAFT 14 (nothing else depends on the function except the role-separation web build).
drop function if exists public.list_open_groups(text);
