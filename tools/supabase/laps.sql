-- The shared lap board for the 3D world (world/game/Leaderboard.js).
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Visitors can only read the board and add a lap; nobody can change or delete one from the site.

create table if not exists public.laps (
  id         bigint generated always as identity primary key,
  name       text        not null check (char_length(name) between 1 and 16 and name ~ '^[A-Za-z0-9 ._''-]+$'),
  time       real        not null check (time between 15 and 900),
  created_at timestamptz not null default now()
);

create index if not exists laps_time on public.laps (time);

alter table public.laps enable row level security;

drop policy if exists "read the board" on public.laps;
create policy "read the board" on public.laps for select to anon using (true);

drop policy if exists "add a lap" on public.laps;
create policy "add a lap" on public.laps for insert to anon with check (true);

grant select, insert on public.laps to anon;

-- ---------------------------------------------------------------------------------------------------------------------
-- Names (added 3 Dec 2026). The same check as world/game/Leaderboard.js nameProblem, so a name posted straight to the API
-- is refused too. Run this block once in the SQL Editor after the part above.
-- A name: at most 10 characters of letters, digits, space, - and _ (truck laps carry 'c.' in front), no leading,
-- trailing or double spaces, at least one letter or digit. Then digits read as letters (0 o, 1 i or l, 3 e, 4 a, 5 s,
-- 7 t, 8 b, 6 and 9 g), ph reads as f, everything but letters goes, a letter may repeat, and the name is read backwards
-- too. ANY words are refused anywhere in the name, WHOLE words only as the whole name. The lists are ROT13, as in
-- Leaderboard.js; keep the two files' lists the same.
create or replace function public.lap_name_ok(n text) returns boolean
language plpgsql immutable as $$
declare
  any_words   text := 'shp shx shd spx sipx six fuvg fulg phag gjng jnax ovgpu ovngpu ogpu juber fyhg pbpx qvpx qvyqb wvmm cravf intvan chffl obbo cbea uragnv zvys nffubyr qhzonff wnpxnff onfgneq crqbcuvyr zbyrfg avtt avtn avte arteb sntt sntbg genaal ergneq puvax tbbx xvxr jrgonpx ornare enturnq gbjryurnq xxx anmv uvgyre';
  whole_words text := 'nff nefr nany nahf phz frk gvg gvgf ubr snt fcvp pbba qlxr cnxv wnc ubzb urvy encr encvfg crqb';
  base text; v text; r text; w text; pat text;
begin
  if n is null then return false; end if;
  if left(n, 2) = 'c.' then n := substr(n, 3); end if;
  if n !~ '^[A-Za-z0-9 _-]{1,10}$' or n !~ '[A-Za-z0-9]' or n <> btrim(n) or position('  ' in n) > 0 then return false; end if;
  base := replace(translate(lower(n), '03456789', 'oeasgtbg'), 'ph', 'f');
  foreach v in array array[translate(base, '1', 'i'), translate(base, '1', 'l'), translate(base, '1l', 'ii')] loop
    v := regexp_replace(v, '[^a-z]', '', 'g');
    foreach r in array array[v, reverse(v)] loop
      foreach w in array string_to_array(any_words, ' ') loop
        pat := regexp_replace(translate(w, 'abcdefghijklmnopqrstuvwxyz', 'nopqrstuvwxyzabcdefghijklm'), '(.)', '\1+', 'g');
        if r ~ pat then return false; end if;
      end loop;
      foreach w in array string_to_array(whole_words, ' ') loop
        pat := regexp_replace(translate(w, 'abcdefghijklmnopqrstuvwxyz', 'nopqrstuvwxyzabcdefghijklm'), '(.)', '\1+', 'g');
        if r ~ ('^' || pat || '$') then return false; end if;
      end loop;
    end loop;
  end loop;
  return true;
end $$;

-- new laps only: rows already in the table are not checked (not valid)
alter table public.laps drop constraint if exists laps_name_ok;
alter table public.laps add constraint laps_name_ok check (public.lap_name_ok(name)) not valid;
