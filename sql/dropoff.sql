-- Where do members drop off? Read only: it changes nothing. Paste into the Supabase SQL Editor and run.
with t as (select (now() at time zone 'Africa/Lagos')::date as today),
c as (select chat_id, count(*) as n, max(day::date) as last_day from checkins group by chat_id),
m as (
  select u.chat_id, coalesce(c.n, 0) as n, c.last_day, t.today,
         t.today - (u.created_at at time zone 'Africa/Lagos')::date as age,
         c.last_day - (u.created_at at time zone 'Africa/Lagos')::date as lasted
  from users u cross join t left join c on c.chat_id = u.chat_id
  where u.onboarded and coalesce(u.active, true)
),
g as (
  select case
    when n = 0 then '2. Never did a first check-in'
    when last_day >= today - 7 then '7. Checked in during the last 7 days'
    when n = 1 then '3. Stopped after 1 check-in'
    when n <= 3 then '4. Stopped after 2 or 3'
    when n <= 7 then '5. Stopped after 4 to 7'
    else '6. Stopped after 8 or more' end as stage, count(*) as members
  from m group by 1
)
select '1. Pressed start, never finished setup' as stage, count(*) as members, null::numeric as percent from users where onboarded is not true
union all
select stage, members, round(100.0 * members / sum(members) over (), 1) from g
union all
select '8. Still checking in ' || lpad(d::text, 2, ' ') || ' or more days after joining',
       count(*) filter (where lasted >= d), round(100.0 * count(*) filter (where lasted >= d) / nullif(count(*), 0), 1)
from m cross join (values (1), (3), (7), (14)) v(d) where age >= d group by d
order by 1;
