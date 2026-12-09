import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import { exigirFilas, explicarError } from "../lib/errores.js";
import { cargarReservas } from "../lib/reservas.js";
import { etiquetaDia, hhmm, nombreSemestre, primerCruce, semestresDelPeriodo } from "../lib/horario.js";
import { useSesion } from "../contexto/Sesion.jsx";
import Aviso, { useAviso } from "../componentes/Aviso.jsx";
import Modal from "../componentes/Modal.jsx";

const ERRORES = { "23505": "Ya existe un curso con ese número para la asignatura en ese semestre. Vuelve a intentarlo." };
const EN_BLANCO = { semestreId: "", asignaturaId: "", profesorId: "", cupos: "" };
const porId = (lista) => new Map(lista.map((item) => [item.id, item]));
const numeroDe = (curso) => Number(curso.numero_curso) || 0;

export default function Cursos() {
  const { universidadId } = useSesion();
  const [datos, setDatos] = useState(null);
  const [nuevo, setNuevo] = useState(EN_BLANCO);
  const [filtro, setFiltro] = useState("");
  const [edicion, setEdicion] = useState(null);
  const [aviso, avisar] = useAviso();

  const cargar = useCallback(async () => {
    const tabla = (nombre) => supabase.from(nombre).select("*").eq("universidad_id", universidadId);
    const resultados = await Promise.all([
      tabla("semestres").order("anio", { ascending: false }).order("numero").order("nombre"),
      tabla("asignaturas").order("codigo"),
      tabla("profesores").order("nombre"),
      tabla("carreras"),
      tabla("malla_curricular"),
      tabla("cursos"),
    ]);
    const fallida = resultados.find((resultado) => resultado.error);
    if (fallida) throw fallida.error;
    const [semestres, asignaturas, profesores, carreras, malla, cursos] = resultados.map((resultado) => resultado.data || []);
    setDatos({ semestres, asignaturas, profesores, carreras, malla, cursos });
  }, [universidadId]);

  useEffect(() => {
    cargar().catch((error) => avisar(explicarError(error)));
  }, [cargar, avisar]);

  const indices = useMemo(
    () =>
      datos && {
        semestres: porId(datos.semestres),
        asignaturas: porId(datos.asignaturas),
        profesores: porId(datos.profesores),
        carreras: porId(datos.carreras),
      },
    [datos],
  );
  const cerrarEdicion = useCallback(() => setEdicion(null), []);

  if (!datos) {
    return (
      <>
        <Aviso aviso={aviso} />
        {!aviso && <p className="cargando">Cargando datos…</p>}
      </>
    );
  }
  const { semestres, asignaturas, profesores, malla, cursos } = datos;

  /** Las carreras de un curso son las de su asignatura; se consultan en la malla, no se guardan en el curso. */
  const carrerasDe = (asignaturaId) =>
    malla
      .filter((m) => m.asignatura_id === asignaturaId)
      .map((m) => `${indices.carreras.get(m.carrera_id)?.nombre || "Carrera"} · semestre ${m.semestre_carrera}`)
      .sort((a, b) => a.localeCompare(b, "es"))
      .join(" / ");
  const tituloCurso = (curso) => {
    const asignatura = indices.asignaturas.get(curso.asignatura_id);
    return `${asignatura?.codigo || ""} · ${asignatura?.nombre || "Asignatura"} · Curso ${curso.numero_curso}`;
  };

  const lista = cursos
    .filter((curso) => !filtro || curso.semestre_id === filtro)
    .sort((a, b) => tituloCurso(a).localeCompare(tituloCurso(b), "es", { numeric: true }) || numeroDe(a) - numeroDe(b));

  async function crear(evento) {
    evento.preventDefault();
    // El número se calcula con los cursos que hay ahora en la base, no con la lista en pantalla.
    const existentes = await supabase.from("cursos").select("numero_curso").eq("asignatura_id", nuevo.asignaturaId).eq("semestre_id", nuevo.semestreId);
    if (existentes.error) return avisar(explicarError(existentes.error));
    const numero = Math.max(0, ...existentes.data.map(numeroDe)) + 1;
    const { error } = await supabase.from("cursos").insert({
      universidad_id: universidadId,
      semestre_id: nuevo.semestreId,
      asignatura_id: nuevo.asignaturaId,
      profesor_id: nuevo.profesorId,
      cupos: Number(nuevo.cupos),
      numero_curso: String(numero),
    });
    if (error) return avisar(explicarError(error, ERRORES));
    setNuevo({ ...nuevo, profesorId: "", cupos: "" });
    await cargar();
    return avisar(`Curso ${numero} creado. Ya puedes programar sus clases en el horario.`, "success");
  }

  /**
   * Un curso con clases programadas no puede recibir un profesor que ya dicta otra clase
   * a la misma hora en el mismo año y número. Devuelve el motivo, o "" si no hay choque.
   */
  async function cruceDeProfesor(curso, profesorId) {
    const semestre = indices.semestres.get(curso.semestre_id);
    const ids = semestresDelPeriodo(semestres, semestre.anio, semestre.numero).map((s) => s.id);
    const reservas = await cargarReservas(universidadId, ids);
    const delPeriodo = porId(reservas.cursos);
    const propias = reservas.bloques.filter((bloque) => bloque.curso_id === curso.id);
    const delProfesor = reservas.bloques.filter((bloque) => bloque.curso_id !== curso.id && delPeriodo.get(bloque.curso_id)?.profesor_id === profesorId);
    const cruce = primerCruce(propias, delProfesor);
    if (!cruce) return "";
    const otro = delPeriodo.get(cruce.otro.curso_id);
    return (
      `${indices.profesores.get(profesorId)?.nombre} ya dicta ${indices.asignaturas.get(otro.asignatura_id)?.nombre} ` +
      `(curso ${otro.numero_curso}, ${indices.semestres.get(otro.semestre_id)?.nombre}) el ${etiquetaDia(cruce.otro.dia).toLowerCase()} ` +
      `de ${hhmm(cruce.otro.hora_inicio)} a ${hhmm(cruce.otro.hora_fin)}, a la misma hora que una clase de este curso. ` +
      "Mueve una de las dos clases o elige otro profesor."
    );
  }

  async function actualizar() {
    const { curso, valores } = edicion;
    try {
      if (valores.profesorId !== curso.profesor_id) {
        const problema = await cruceDeProfesor(curso, valores.profesorId);
        if (problema) return setEdicion({ ...edicion, error: problema });
      }
      exigirFilas(
        await supabase
          .from("cursos")
          .update({ profesor_id: valores.profesorId, cupos: Number(valores.cupos) })
          .eq("id", curso.id)
          .eq("universidad_id", universidadId)
          .select("id"),
      );
      setEdicion(null);
      await cargar();
      return avisar("Curso actualizado correctamente.", "success");
    } catch (error) {
      return setEdicion((previa) => previa && { ...previa, error: explicarError(error) });
    }
  }

  async function eliminar(curso) {
    try {
      const bloques = await supabase.from("bloques_horario").select("id", { count: "exact", head: true }).eq("curso_id", curso.id);
      if (bloques.error) throw bloques.error;
      const consecuencia = bloques.count ? `Se eliminarán sus ${bloques.count} clase(s) programadas.` : "No tiene clases programadas.";
      if (!window.confirm(`¿Quieres eliminar «${tituloCurso(curso)}»? ${consecuencia}`)) return;
      exigirFilas(await supabase.from("cursos").delete().eq("id", curso.id).eq("universidad_id", universidadId).select("id"));
      await cargar();
      avisar("Curso eliminado correctamente.", "success");
    } catch (error) {
      avisar(explicarError(error));
    }
  }

  const faltan = [!semestres.length && "un semestre", !asignaturas.length && "una asignatura", !profesores.length && "un profesor"].filter(Boolean);

  return (
    <>
      <header className="encabezado">
        <div>
          <p className="sobretitulo">Oferta del período</p>
          <h1 className="h3 mb-1">Cursos</h1>
          <p className="text-secondary mb-0">Un curso es una asignatura dictada en un semestre académico, con su profesor y sus cupos.</p>
        </div>
      </header>

      <Aviso aviso={aviso} onCerrar={() => avisar(null)} />

      <section className="tarjeta">
        <h2 className="h6 mb-3">Nuevo curso</h2>
        {faltan.length > 0 && <p className="nota nota-info">Para crear un curso primero registra {faltan.join(", ")}.</p>}
        <form className="row g-3" onSubmit={crear}>
          <div className="col-md-6">
            <label className="form-label" htmlFor="cursoSemestre">
              Semestre académico
            </label>
            <select id="cursoSemestre" className="form-select" required value={nuevo.semestreId} onChange={(e) => setNuevo({ ...nuevo, semestreId: e.target.value })}>
              <option value="">Selecciona un semestre</option>
              {semestres.map((s) => (
                <option key={s.id} value={s.id}>
                  {nombreSemestre(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-6">
            <label className="form-label" htmlFor="cursoAsignatura">
              Asignatura
            </label>
            <select id="cursoAsignatura" className="form-select" required value={nuevo.asignaturaId} onChange={(e) => setNuevo({ ...nuevo, asignaturaId: e.target.value })}>
              <option value="">Selecciona una asignatura</option>
              {asignaturas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.codigo} · {a.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-6">
            <label className="form-label" htmlFor="cursoProfesor">
              Profesor
            </label>
            <select id="cursoProfesor" className="form-select" required value={nuevo.profesorId} onChange={(e) => setNuevo({ ...nuevo, profesorId: e.target.value })}>
              <option value="">Selecciona un profesor</option>
              {profesores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-6">
            <label className="form-label" htmlFor="cursoCupos">
              Cupos
            </label>
            <input id="cursoCupos" className="form-control" type="number" min="0" step="1" required value={nuevo.cupos} onChange={(e) => setNuevo({ ...nuevo, cupos: e.target.value })} />
          </div>
          {nuevo.asignaturaId && (
            <div className="col-12">
              <p className="nota nota-info mb-0">
                <strong>Carreras de la asignatura:</strong>{" "}
                {carrerasDe(nuevo.asignaturaId) || (
                  <>
                    ninguna todavía. El curso no aparecerá en ningún horario hasta que la asocies a una carrera en <Link to="/asignaturas">Asignaturas</Link>.
                  </>
                )}
              </p>
            </div>
          )}
          <div className="col-12">
            <button className="btn btn-primary" type="submit">
              Crear curso
            </button>
          </div>
        </form>
      </section>

      <section className="tarjeta">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
          <h2 className="h6 mb-0">
            Cursos registrados<span className="contador">{lista.length}</span>
          </h2>
          <select className="form-select form-select-sm w-auto" aria-label="Filtrar por semestre académico" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todos los semestres</option>
            {semestres.map((s) => (
              <option key={s.id} value={s.id}>
                {nombreSemestre(s)}
              </option>
            ))}
          </select>
        </div>
        {!lista.length ? (
          <p className="text-secondary mb-0">No hay cursos {filtro ? "en este semestre" : "todavía"}.</p>
        ) : (
          <div className="lista">
            {lista.map((curso) => (
              <div key={curso.id} className="fila">
                <div>
                  <strong>{tituloCurso(curso)}</strong>
                  <small>
                    {indices.semestres.get(curso.semestre_id)?.nombre} · {indices.profesores.get(curso.profesor_id)?.nombre || "Sin profesor"} · {curso.cupos ?? 0} cupos
                  </small>
                  <small>{carrerasDe(curso.asignatura_id) || "Sin carreras asignadas"}</small>
                </div>
                <div className="acciones">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary"
                    onClick={() => setEdicion({ curso, valores: { profesorId: curso.profesor_id || "", cupos: String(curso.cupos ?? 0) }, error: "" })}
                  >
                    Editar
                  </button>
                  <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => eliminar(curso)}>
                    Eliminar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {edicion && (
        <Modal
          titulo={tituloCurso(edicion.curso)}
          onCerrar={cerrarEdicion}
          onSubmit={actualizar}
          pie={
            <>
              <button type="button" className="btn btn-outline-secondary" onClick={cerrarEdicion}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar cambios
              </button>
            </>
          }
        >
          <p className="text-secondary small">
            {indices.semestres.get(edicion.curso.semestre_id)?.nombre}. La asignatura y el semestre de un curso no se pueden cambiar.
          </p>
          <div className="mb-3">
            <label className="form-label" htmlFor="editarProfesor">
              Profesor
            </label>
            <select
              id="editarProfesor"
              className="form-select"
              required
              value={edicion.valores.profesorId}
              onChange={(e) => setEdicion({ ...edicion, error: "", valores: { ...edicion.valores, profesorId: e.target.value } })}
            >
              <option value="">Selecciona un profesor</option>
              {profesores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="editarCupos">
              Cupos
            </label>
            <input
              id="editarCupos"
              className="form-control"
              type="number"
              min="0"
              step="1"
              required
              value={edicion.valores.cupos}
              onChange={(e) => setEdicion({ ...edicion, error: "", valores: { ...edicion.valores, cupos: e.target.value } })}
            />
          </div>
          {edicion.error && (
            <p className="nota nota-error mt-3" role="alert">
              {edicion.error}
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
