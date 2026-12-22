-- Stage 22: share cards (fast invite, 7-day dare, Ramadan wrapped) and invite source tracking.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again. Needs stage 21 first.
alter table users add column if not exists ref_src text;
alter table users add column if not exists last_wrapped text;

-- After a few days: which card brought members in?
-- select ref_src, count(*) as members from users where referred_by is not null and onboarded group by ref_src order by members desc;
