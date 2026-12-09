-- Completa la validación de reservas de 202612080001_periodos_y_reservas.sql.
-- Aquella migración revisa cruces al insertar o mover un bloque. Quedaban dos caminos
-- por los que se podía crear un cruce sin tocar ningún bloque:
--   1. Cambiar el profesor de un curso que ya tiene clases programadas.
--   2. Cambiar el año o el número de un semestre que ya tiene clases programadas.
-- La interfaz ya los revisa antes de guardar; estos triggers protegen el guardado
-- cuando dos personas trabajan al mismo tiempo. Se puede ejecutar más de una vez.

begin;

-- 1. Un curso no puede recibir un profesor que ya dicta otra clase a la misma hora
--    en un semestre del mismo año y número.
create or replace function public.validar_profesor_curso() returns trigger
language plpgsql security invoker set search_path = public as $$
declare periodo record;
begin
  if new.profesor_id is null or new.profesor_id is not distinct from old.profesor_id then
    return new;
  end if;
  select s.universidad_id, s.anio, s.numero into strict periodo
    from semestres s where s.id = new.semestre_id;
  if exists (
    select 1
    from bloques_horario propio
    join bloques_horario otro
      on otro.dia = propio.dia
     and otro.hora_inicio < propio.hora_fin
     and propio.hora_inicio < otro.hora_fin
     and otro.curso_id <> propio.curso_id
    join cursos c on c.id = otro.curso_id
    join semestres s on s.id = c.semestre_id
    where propio.curso_id = new.id
      and c.profesor_id = new.profesor_id
      and s.universidad_id = periodo.universidad_id
      and s.anio = periodo.anio
      and s.numero = periodo.numero
  ) then
    raise exception 'El profesor ya tiene otra clase a la misma hora que una clase de este curso.';
  end if;
  return new;
end;
$$;

drop trigger if exists validar_profesor on public.cursos;
create trigger validar_profesor before update of profesor_id on public.cursos
for each row execute function public.validar_profesor_curso();

-- 2. Un semestre no puede pasar a un año y número donde sus clases chocan,
--    en sala o en profesor, con las de otro semestre de ese mismo año y número.
create or replace function public.validar_periodo_semestre() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.anio = old.anio and new.numero = old.numero then
    return new;
  end if;
  if exists (
    select 1
    from bloques_horario propio
    join cursos cp on cp.id = propio.curso_id
    join bloques_horario otro
      on otro.dia = propio.dia
     and otro.hora_inicio < propio.hora_fin
     and propio.hora_inicio < otro.hora_fin
    join cursos co on co.id = otro.curso_id
    join semestres so on so.id = co.semestre_id
    where cp.semestre_id = new.id
      and so.id <> new.id
      and so.universidad_id = new.universidad_id
      and so.anio = new.anio
      and so.numero = new.numero
      and (otro.aula_id = propio.aula_id or co.profesor_id = cp.profesor_id)
  ) then
    raise exception 'Las clases de este semestre chocan en sala o profesor con otro semestre de ese año y número.';
  end if;
  return new;
end;
$$;

drop trigger if exists validar_periodo on public.semestres;
create trigger validar_periodo before update of anio, numero on public.semestres
for each row execute function public.validar_periodo_semestre();

commit;

notify pgrst, 'reload schema';
