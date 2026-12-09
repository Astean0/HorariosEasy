// Lógica pura del horario: tramos, solapamientos, visibilidad y ocupación.
// No consulta la base; recibe los datos ya cargados para poder probarse sola.

export const DIAS = [
  ["lunes", "Lunes"],
  ["martes", "Martes"],
  ["miercoles", "Miércoles"],
  ["jueves", "Jueves"],
  ["viernes", "Viernes"],
  ["sabado", "Sábado"],
];

export const TIPOS = [
  ["catedra", "Cátedra"],
  ["laboratorio", "Laboratorio"],
  ["ayudantia", "Ayudantía"],
  ["taller", "Taller"],
];

export const etiquetaDia = (dia) => DIAS.find(([valor]) => valor === dia)?.[1] || dia;
export const etiquetaTipo = (tipo) => TIPOS.find(([valor]) => valor === tipo)?.[1] || tipo;

/** "08:00:00" → "08:00" */
export const hhmm = (hora) => (hora || "").slice(0, 5);
export const aMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const aHora = (minutos) => [Math.floor(minutos / 60), minutos % 60].map((n) => String(n).padStart(2, "0")).join(":");

/** Jornada de 08:00 a 20:00 con clases de 90 minutos y pausas de 10: siete tramos. */
export function generarTramos({ inicio = 480, fin = 1200, clase = 90, pausa = 10 } = {}) {
  const tramos = [];
  for (let minuto = inicio; minuto + clase <= fin; minuto += clase + pausa) {
    tramos.push({ inicio: aHora(minuto), fin: aHora(minuto + clase) });
  }
  return tramos;
}
export const TRAMOS = generarTramos();

export const duracion = (bloque) => aMinutos(bloque.hora_fin) - aMinutos(bloque.hora_inicio);

/** Mismo día y parte del intervalo en común. Si uno termina justo cuando empieza el otro, no se pisan. */
export function seSolapan(a, b) {
  return a.dia === b.dia && aMinutos(a.hora_inicio) < aMinutos(b.hora_fin) && aMinutos(b.hora_inicio) < aMinutos(a.hora_fin);
}

/** Semestres que comparten salas y profesores: mismo año y número, sin importar el nombre. */
export function semestresDelPeriodo(semestres, anio, numero) {
  return semestres.filter((s) => s.anio === anio && s.numero === numero);
}

/** QUÉ MOSTRAR: cursos del semestre académico exacto cuya asignatura está en la malla elegida. */
export function cursosVisibles({ cursos, malla, semestreId, carreraId, semestreCarrera }) {
  const asignaturas = new Set(
    malla
      .filter((m) => m.carrera_id === carreraId && Number(m.semestre_carrera) === Number(semestreCarrera))
      .map((m) => m.asignatura_id),
  );
  return cursos.filter((c) => c.semestre_id === semestreId && asignaturas.has(c.asignatura_id));
}

/**
 * QUÉ ESTÁ OCUPADO: salas y profesores con reserva en el tramo, mirando todos los bloques
 * del período (mismo año y número). Devuelve el bloque que ocupa cada recurso.
 */
export function ocupacion({ bloques, cursosPorId, tramo, excluirBloqueId }) {
  const salas = new Map();
  const profesores = new Map();
  for (const bloque of bloques) {
    if (bloque.id === excluirBloqueId || !seSolapan(bloque, tramo)) continue;
    if (!salas.has(bloque.aula_id)) salas.set(bloque.aula_id, bloque);
    const profesorId = cursosPorId.get(bloque.curso_id)?.profesor_id;
    if (profesorId && !profesores.has(profesorId)) profesores.set(profesorId, bloque);
  }
  return { salas, profesores };
}

/** Minutos semanales asignados a cada profesor en el período. */
export function minutosPorProfesor(bloques, cursosPorId) {
  const minutos = new Map();
  for (const bloque of bloques) {
    const profesorId = cursosPorId.get(bloque.curso_id)?.profesor_id;
    if (profesorId) minutos.set(profesorId, (minutos.get(profesorId) || 0) + duracion(bloque));
  }
  return minutos;
}

/** Primer par de bloques (uno de cada lista) que se pisan, o null. */
export function primerCruce(propios, otros) {
  for (const propio of propios) {
    const otro = otros.find((candidato) => candidato.id !== propio.id && seSolapan(propio, candidato));
    if (otro) return { propio, otro };
  }
  return null;
}

/** Como primerCruce, pero solo cuenta si además comparten sala o profesor. */
export function primerCruceDeRecursos(propios, otros, cursosPorId) {
  for (const propio of propios) {
    const profesorPropio = cursosPorId.get(propio.curso_id)?.profesor_id;
    for (const otro of otros) {
      if (otro.id === propio.id || !seSolapan(propio, otro)) continue;
      if (otro.aula_id === propio.aula_id) return { propio, otro, recurso: "sala" };
      const profesorOtro = cursosPorId.get(otro.curso_id)?.profesor_id;
      if (profesorPropio && profesorPropio === profesorOtro) return { propio, otro, recurso: "profesor" };
    }
  }
  return null;
}

/** 630 → "10,5" ; 600 → "10" */
export const horasTexto = (minutos) => String(Math.round((minutos / 60) * 10) / 10).replace(".", ",");

/** "2026-1" o "2026-1 repitentes (2026-1)": el nombre, más año y número cuando no los incluye. */
export const nombreSemestre = (s) => (s.nombre === `${s.anio}-${s.numero}` ? s.nombre : `${s.nombre} (${s.anio}-${s.numero})`);
