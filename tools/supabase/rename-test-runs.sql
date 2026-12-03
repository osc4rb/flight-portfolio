-- One-off, 3 Dec 2026 (Oscar: before the push, the test runs on both boards become "Test 1", "Test 2" and so on, oldest
-- first). Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run. Truck laps keep their 'c.' prefix.
with numbered as (
  select id, left(name, 2) = 'c.' as car,
         row_number() over (partition by left(name, 2) = 'c.' order by created_at, id) as k
  from public.laps
)
update public.laps l set name = case when n.car then 'c.Test ' || n.k else 'Test ' || n.k end
from numbered n where l.id = n.id;
