-- Allow user-defined muscle_group and equipment labels (1..40 trimmed characters) on public.exercises.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.exercises'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%muscle_group%'
        or pg_get_constraintdef(oid) ilike '%equipment%'
      )
  loop
    execute format('alter table public.exercises drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.exercises
  add constraint exercises_muscle_group_check
    check (length(trim(muscle_group)) between 1 and 40),
  add constraint exercises_equipment_check
    check (length(trim(equipment)) between 1 and 40);
