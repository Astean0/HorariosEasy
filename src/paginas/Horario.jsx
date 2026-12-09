import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import { explicarError } from "../lib/errores.js";
import { cargarReservas } from "../lib/reservas.js";
import {
  DIAS,
  TRAMOS,
  cursosVisibles,
  etiquetaDia,
  etiquetaTipo,
  hhmm,
  horasTexto,
  minutosPorProfesor,
  nombreSemestre,
  seSolapan,
  semestresDelPeriodo,
} from "../lib/horario.js";
import { useSesion } from "../contexto/Sesion.jsx";
import Aviso, { useAviso } from "../componentes/Aviso.jsx";
import EditorBloque from "../componentes/EditorBloque.jsx";

const SIN_RESERVAS = { cursos: [], bloques: [] };
const claveFiltros = (universidadId) => `horariosEasy.${universidadId}.filtros`;
const porId = (lista) => new Map(lista.map((item) => [item.id, item]));
const numeroDe = (curso) => Number(curso.numero_curso) || 0;

function leerFiltros(universidadId) {
  try {
    return { semestreId: "", carreraId: "", semestreCarrera: "", ...JSON.parse(sessionStorage.getItem(claveFiltros(universidadId))) };
  } catch {
    return { semestreId: "", carreraId: "", semestreCarrera: "" };
  }
}

async function cargarBase(universidadId) {
  const tabla = (nombre) => supabase.from(nombre).select("*").eq("universidad_id", universidadId);
  const resultados = await Promise.all([
    tabla("semestres").order("anio", { ascending: false }).order("numero").order("nombre"),
    tabla("carreras").order("nombre"),
    tabla("asignaturas").order("codigo"),
    tabla("profesores").order("nombre"),
    tabla("aulas").order("nombre"),
    tabla("malla_curricular"),
  ]);
  const fallida = resultados.find((resultado) => resultado.error);
  if (fallida) throw fallida.error;
  const [semestres, carreras, asignaturas, profesores, aulas, malla] = resultados.map((resultado) => resultado.data || []);
  return { semestres, carreras, asignaturas, profesores, aulas, malla };
}

export default function Horario() {
  const { universidadId } = useSesion();
  const [base, setBase] = useState(null);
  const [filtros, setFiltros] = useState(() => leerFiltros(universidadId));
  const [reservas, setReservas] = useState(SIN_RESERVAS);
  const [recarga, setRecarga] = useState(0);
  const [recargaBase, setRecargaBase] = useState(0);
  const [editor, setEditor] = useState(null);
  const [aviso, avisar] = useAviso();

  useEffect(() => {
    let vigente = true;
    cargarBase(universidadId)
      .then((datos) => vigente && setBase(datos))
      .catch((error) => vigente && avisar(explicarError(error)));
    return () => {
      vigente = false;
    };
  }, [universidadId, avisar, recargaBase]);

  function filtrar(campos) {
    const nuevos = { ...filtros, ...campos };
    setFiltros(nuevos);
    sessionStorage.setItem(claveFiltros(universidadId), JSON.stringify(nuevos));
  }

  // Los filtros guardados se validan contra los datos actuales en vez de confiar en ellos.
  const semestre = base?.semestres.find((s) => s.id === filtros.semestreId) || null;
  const carrera = base?.carreras.find((c) => c.id === filtros.carreraId) || null;
  const niveles = useMemo(
    () =>
      carrera
        ? [...new Set(base.malla.filter((m) => m.carrera_id === carrera.id).map((m) => Number(m.semestre_carrera)))].sort((a, b) => a - b)
        : [],
    [base, carrera],
  );
  const nivel = niveles.includes(Number(filtros.semestreCarrera)) ? Number(filtros.semestreCarrera) : null;
  const listo = Boolean(semestre && carrera && nivel);

  // DISPONIBILIDAD: reservas de todos los semestres con el mismo año y número que el elegido.
  useEffect(() => {
    if (!semestre) {
      setReservas(SIN_RESERVAS);
      return undefined;
    }
    let vigente = true;
    const ids = semestresDelPeriodo(base.semestres, semestre.anio, semestre.numero).map((s) => s.id);
    cargarReservas(universidadId, ids)
      .then((datos) => vigente && setReservas(datos))
      .catch((error) => vigente && avisar(explicarError(error)));
    return () => {
      vigente = false;
    };
  }, [base, semestre, recarga, universidadId, avisar]);

  const indices = useMemo(
    () =>
      base && {
        semestres: porId(base.semestres),
        carreras: porId(base.carreras),
        asignaturas: porId(base.asignaturas),
        profesores: porId(base.profesores),
        aulas: porId(base.aulas),
      },
    [base],
  );
  const cursosPorId = useMemo(() => porId(reservas.cursos), [reservas]);
  const minutos = useMemo(() => minutosPorProfesor(reservas.bloques, cursosPorId), [reservas, cursosPorId]);

  // VISIBILIDAD: solo los cursos del semestre académico exacto y de la malla elegida.
  const visibles = useMemo(() => {
    if (!listo) return [];
    const nombre = (curso) => indices.asignaturas.get(curso.asignatura_id)?.nombre || "";
    return cursosVisibles({ cursos: reservas.cursos, malla: base.malla, semestreId: semestre.id, carreraId: carrera.id, semestreCarrera: nivel }).sort(
      (a, b) => nombre(a).localeCompare(nombre(b), "es") || numeroDe(a) - numeroDe(b),
    );
  }, [listo, reservas, base, indices, semestre, carrera, nivel]);
  const bloquesVisibles = useMemo(() => {
    const ids = new Set(visibles.map((curso) => curso.id));
    return reservas.bloques.filter((bloque) => ids.has(bloque.curso_id));
  }, [visibles, reservas]);

  /** Texto que identifica una reserva: asignatura, curso, carreras, período, sala y hora. */
  const describir = useCallback(
    (bloque) => {
      const curso = cursosPorId.get(bloque.curso_id);
      const carreras = base.malla
        .filter((m) => m.asignatura_id === curso?.asignatura_id)
        .map((m) => `${indices.carreras.get(m.carrera_id)?.nombre} sem. ${m.semestre_carrera}`)
        .join(" / ");
      return [
        indices.asignaturas.get(curso?.asignatura_id)?.nombre,
        curso && `Curso ${curso.numero_curso}`,
        carreras,
        indices.semestres.get(curso?.semestre_id)?.nombre,
        indices.aulas.get(bloque.aula_id)?.nombre,
        `${etiquetaDia(bloque.dia)} ${hhmm(bloque.hora_inicio)}–${hhmm(bloque.hora_fin)}`,
      ]
        .filter(Boolean)
        .join(" · ");
    },
    [base, indices, cursosPorId],
  );

  const cerrarEditor = useCallback(() => setEditor(null), []);
  const alCambiar = useCallback(
    // `cambioMalla`: se quitó una asignatura de la carrera, así que también hay que recargar la malla.
    (mensaje, cambioMalla) => {
      setRecarga((n) => n + 1);
      if (cambioMalla) setRecargaBase((n) => n + 1);
      if (mensaje) {
        setEditor(null);
        avisar(mensaje, "success");
      }
    },
    [avisar],
  );

  if (!base) {
    return (
      <>
        <Aviso aviso={aviso} />
        {!aviso && <p className="cargando">Cargando datos…</p>}
      </>
    );
  }

  const sobrecargado = (profesor) => profesor && (minutos.get(profesor.id) || 0) > profesor.horas_maximas_semanales * 60;

  return (
    <>
      <header className="encabezado">
        <div>
          <p className="sobretitulo">Planificación académica</p>
          <h1 className="h3 mb-1">Horario de clases</h1>
          <p className="text-secondary mb-0">Haz clic en un tramo para programar una clase, o en una clase para editarla.</p>
        </div>
      </header>

      <section className="tarjeta filtros">
        <div>
          <label className="form-label" htmlFor="filtroSemestre">
            Semestre académico
          </label>
          <select id="filtroSemestre" className="form-select" value={semestre?.id || ""} onChange={(e) => filtrar({ semestreId: e.target.value })}>
            <option value="">Selecciona un semestre</option>
            {base.semestres.map((s) => (
              <option key={s.id} value={s.id}>
                {nombreSemestre(s)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="filtroCarrera">
            Carrera
          </label>
          <select
            id="filtroCarrera"
            className="form-select"
            value={carrera?.id || ""}
            onChange={(e) => filtrar({ carreraId: e.target.value, semestreCarrera: "" })}
          >
            <option value="">Selecciona una carrera</option>
            {base.carreras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="filtroNivel">
            Semestre de la carrera
          </label>
          <select
            id="filtroNivel"
            className="form-select"
            value={nivel || ""}
            disabled={!carrera}
            onChange={(e) => filtrar({ semestreCarrera: e.target.value })}
          >
            <option value="">{carrera && !niveles.length ? "La carrera no tiene asignaturas" : "Selecciona un semestre"}</option>
            {niveles.map((n) => (
              <option key={n} value={n}>
                Semestre {n}
              </option>
            ))}
          </select>
        </div>
      </section>

      <Aviso aviso={aviso} onCerrar={() => avisar(null)} />

      {!listo && (
        <p className="nota nota-info">
          Elige el semestre académico, la carrera y el semestre de la carrera para ver y editar su horario.
          {carrera && !niveles.length && (
            <>
              {" "}
              Esta carrera aún no tiene asignaturas: agrégalas en <Link to="/asignaturas">Asignaturas</Link>.
            </>
          )}
        </p>
      )}
      {listo && !visibles.length && (
        <p className="nota nota-info">
          No hay cursos de {carrera.nombre}, semestre {nivel}, en {semestre.nombre}. Créalos en <Link to="/cursos">Cursos</Link> para poder programarlos.
        </p>
      )}

      <section className="tarjeta grilla-marco">
        <div className={`grilla${listo ? "" : " grilla-inactiva"}`} aria-label="Horario semanal de lunes a sábado">
          <div className="grilla-esquina" />
          {DIAS.map(([dia, etiqueta]) => (
            <div key={dia} className="grilla-dia">
              {etiqueta}
            </div>
          ))}
          {TRAMOS.map((tramo) => (
            <Fragment key={tramo.inicio}>
              <div className="grilla-hora">
                {tramo.inicio}
                <span>{tramo.fin}</span>
              </div>
              {DIAS.map(([dia, etiqueta]) => {
                const celda = { dia, hora_inicio: tramo.inicio, hora_fin: tramo.fin };
                return (
                  <div key={dia} className="celda">
                    {bloquesVisibles
                      .filter((bloque) => seSolapan(bloque, celda))
                      .map((bloque) => {
                        const curso = cursosPorId.get(bloque.curso_id);
                        const sala = indices.aulas.get(bloque.aula_id);
                        const profesor = indices.profesores.get(curso?.profesor_id);
                        const fueraDeTramo = hhmm(bloque.hora_inicio) !== tramo.inicio || hhmm(bloque.hora_fin) !== tramo.fin;
                        return (
                          <button key={bloque.id} type="button" className={`bloque bloque-${bloque.tipo}`} onClick={() => setEditor({ bloque })}>
                            <strong>{indices.asignaturas.get(curso?.asignatura_id)?.nombre || "Asignatura"}</strong>
                            <span>
                              Curso {curso?.numero_curso} · {etiquetaTipo(bloque.tipo)}
                            </span>
                            <span>
                              {sala?.nombre || "Sala"} · {profesor?.nombre || "Sin profesor"}
                            </span>
                            {fueraDeTramo && (
                              <span>
                                {hhmm(bloque.hora_inicio)}–{hhmm(bloque.hora_fin)}
                              </span>
                            )}
                            {curso?.cupos > sala?.capacidad && <span className="bloque-aviso">Capacidad insuficiente</span>}
                            {sobrecargado(profesor) && <span className="bloque-aviso">Sobrecarga del profesor</span>}
                          </button>
                        );
                      })}
                    <button
                      type="button"
                      className="celda-agregar"
                      disabled={!listo}
                      aria-label={`Agregar clase: ${etiqueta} ${tramo.inicio}–${tramo.fin}`}
                      onClick={() => setEditor({ dia, inicio: tramo.inicio, fin: tramo.fin })}
                    >
                      +
                    </button>
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </section>

      {listo && visibles.length > 0 && (
        <section className="tarjeta">
          <h2 className="h6 mb-3">Cursos de esta vista</h2>
          <div className="lista">
            {visibles.map((curso) => {
              const profesor = indices.profesores.get(curso.profesor_id);
              const clases = bloquesVisibles.filter((bloque) => bloque.curso_id === curso.id).length;
              return (
                <div key={curso.id} className="fila">
                  <div>
                    <strong>
                      {indices.asignaturas.get(curso.asignatura_id)?.nombre} · Curso {curso.numero_curso}
                    </strong>
                    <small>
                      {profesor
                        ? `${profesor.nombre} · ${horasTexto(minutos.get(profesor.id) || 0)} de ${profesor.horas_maximas_semanales} h semanales`
                        : "Sin profesor asignado"}
                      {" · "}
                      {curso.cupos ?? 0} cupos
                    </small>
                  </div>
                  <span className={`etiqueta${clases ? "" : " etiqueta-pendiente"}`}>
                    {clases ? `${clases} clase${clases === 1 ? "" : "s"} por semana` : "Sin programar"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {editor && (
        <EditorBloque
          key={editor.bloque?.id || `${editor.dia}-${editor.inicio}`}
          editor={editor}
          visibles={visibles}
          aulas={base.aulas}
          indices={indices}
          bloques={reservas.bloques}
          cursosPorId={cursosPorId}
          minutos={minutos}
          describir={describir}
          carrera={carrera}
          malla={base.malla}
          onCerrar={cerrarEditor}
          onCambio={alCambiar}
        />
      )}
    </>
  );
}
