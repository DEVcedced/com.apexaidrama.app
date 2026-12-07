-- Review-only legacy AdMob schema cleanup notes; this file is not a migration.
-- Inspect the existing schema and confirm no production data depends on these
-- legacy objects before running any destructive cleanup.

select table_schema, table_name
from information_schema.tables
where table_schema in ('public', 'private')
  and table_name ilike '%admob%'
order by table_schema, table_name;

select routine_schema, routine_name, data_type
from information_schema.routines
where routine_schema in ('public', 'private')
  and routine_name ilike '%admob%'
order by routine_schema, routine_name;
