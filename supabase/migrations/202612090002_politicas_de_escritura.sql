-- Permite a los usuarios autenticados leer y modificar los datos académicos.
-- Sigue la regla del proyecto: toda persona con sesión puede administrar.
-- Sin estas políticas, la app muestra "Tu usuario no tiene permisos para esta operación"
-- al guardar, editar o eliminar. Se puede ejecutar más de una vez.
--
-- OJO: si el registro de cuentas está abierto en Supabase (Authentication), cualquiera
-- que cree una cuenta podrá modificar los datos. Desactiva el registro si no lo quieres.
-- La tabla universidades no se toca: sigue siendo de solo lectura desde la app.

do $$
declare tabla text;
begin
  foreach tabla in array array[
    'carreras', 'profesores', 'aulas', 'asignaturas',
    'malla_curricular', 'semestres', 'cursos', 'bloques_horario'
  ] loop
    execute format('alter table public.%I enable row level security', tabla);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tabla);
    execute format('drop policy if exists "autenticados administran" on public.%I', tabla);
    execute format(
      'create policy "autenticados administran" on public.%I for all to authenticated using (true) with check (true)',
      tabla
    );
  end loop;
end;
$$;
