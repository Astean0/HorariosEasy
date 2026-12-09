-- Se puede ejecutar más de una vez: reemplaza lo que ya exista.
-- Si falla en la primera restricción, hay dos semestres con el mismo nombre: renombra uno y vuelve a ejecutar.
begin;

alter table public.semestres drop constraint if exists semestres_universidad_nombre_key;
alter table public.semestres add constraint semestres_universidad_nombre_key unique (universidad_id, nombre);
alter table public.semestres drop constraint if exists semestres_universidad_id_anio_numero_key;

create or replace function public.crear_semestre(datos jsonb, universidad uuid, origen uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare nuevo uuid;
begin
  if origen is not null and not exists (
    select 1 from semestres where id = origen and universidad_id = universidad
  ) then raise exception 'No se encuentra el semestre de origen.'; end if;
  insert into semestres(universidad_id, nombre, anio, numero, fecha_inicio, fecha_fin)
  values (universidad, trim(datos->>'nombre'), (datos->>'anio')::smallint,
          (datos->>'numero')::smallint, (datos->>'fecha_inicio')::date, (datos->>'fecha_fin')::date)
  returning id into nuevo;
  insert into cursos(universidad_id, semestre_id, asignatura_id, profesor_id, numero_curso, cupos)
  select universidad, nuevo, asignatura_id, profesor_id, numero_curso, cupos
  from cursos where semestre_id = origen and universidad_id = universidad;
  return nuevo;
end;
$$;

create or replace function public.validar_reserva_bloque() returns trigger
language plpgsql security invoker set search_path = public as $$
declare periodo record;
begin
  select s.universidad_id, s.anio, s.numero, c.profesor_id into strict periodo
    from cursos c join semestres s on s.id = c.semestre_id where c.id = new.curso_id;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('/',periodo.universidad_id,periodo.anio,periodo.numero,new.dia),0));
  if exists (
    select 1 from bloques_horario b join cursos c on b.curso_id = c.id
    join semestres s on c.semestre_id = s.id
    where s.universidad_id = periodo.universidad_id and s.anio = periodo.anio and s.numero = periodo.numero
      and b.id <> new.id and b.dia = new.dia and b.hora_inicio < new.hora_fin and new.hora_inicio < b.hora_fin
      and (b.aula_id = new.aula_id or c.profesor_id = periodo.profesor_id)
  ) then raise exception 'La sala o el profesor ya tiene una reserva en ese tramo.'; end if;
  return new;
end;
$$;

drop trigger if exists validar_reserva on public.bloques_horario;
create trigger validar_reserva before insert or update on public.bloques_horario
for each row execute function public.validar_reserva_bloque();

commit;

-- Avisa a la API de Supabase que hay funciones nuevas.
notify pgrst, 'reload schema';
