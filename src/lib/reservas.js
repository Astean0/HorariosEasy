import { supabase } from "./supabase.js";

const LOTE = 80; // los ids viajan en la URL; se consultan por partes para no excederla

/** Bloques de una lista de cursos. */
export async function cargarBloques(cursoIds) {
  const bloques = [];
  for (let desde = 0; desde < cursoIds.length; desde += LOTE) {
    const resultado = await supabase.from("bloques_horario").select("*").in("curso_id", cursoIds.slice(desde, desde + LOTE));
    if (resultado.error) throw resultado.error;
    bloques.push(...resultado.data);
  }
  return bloques;
}

/** Cursos y bloques de uno o varios semestres académicos. */
export async function cargarReservas(universidadId, semestreIds) {
  if (!semestreIds.length) return { cursos: [], bloques: [] };
  const resultado = await supabase.from("cursos").select("*").eq("universidad_id", universidadId).in("semestre_id", semestreIds);
  if (resultado.error) throw resultado.error;
  const cursos = resultado.data || [];
  return { cursos, bloques: await cargarBloques(cursos.map((curso) => curso.id)) };
}
