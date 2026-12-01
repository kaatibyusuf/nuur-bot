-- Stage 7: sale codes. Safe to run more than once.
alter table codes add column if not exists ref text;
alter table codes add column if not exists note text;
create unique index if not exists codes_ref_key on codes (ref) where ref is not null;
