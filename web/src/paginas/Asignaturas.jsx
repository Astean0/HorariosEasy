import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { exigirFilas, explicarError } from "../lib/errores.js";
import { useSesion } from "../contexto/Sesion.jsx";
import Aviso, { useAviso } from "../componentes/Aviso.jsx";
import Modal from "../componentes/Modal.jsx";
import Catalogo from "./Catalogo.jsx";

const TIPOS_MALLA = [
  ["obligatoria", "Obligatoria"],
  ["electiva", "Electiva"],
];
const YA_ASOCIADA = { "23505": "La asignatura ya está asociada a esa carrera. Edita la relación existente." };

function CamposRelacion({ valores, onCambio, prefijo }) {
  return (
    <>
      <div className="col-md-3">
        <label className="form-label" htmlFor={`${prefijo}nivel`}>
          Semestre de la carrera
        </label>
        <input
          id={`${prefijo}nivel`}
          className="form-control"
          type="number"
          min="1"
          max="14"
          step="1"
          required
          value={valores.semestre_carrera}
          onChange={(e) => onCambio({ ...valores, semestre_carrera: e.target.value })}
        />
      </div>
      <div className="col-md-3">
        <label className="form-label" htmlFor={`${prefijo}tipo`}>
          Tipo
        </label>
        <select id={`${prefijo}tipo`} className="form-select" value={valores.tipo} onChange={(e) => onCambio({ ...valores, tipo: e.target.value })}>
          {TIPOS_MALLA.map(([valor, etiqueta]) => (
            <option key={valor} value={valor}>
              {etiqueta}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** Malla curricular: en qué carreras y en qué semestre de cada una se cursa una asignatura. */
function CarrerasDeAsignaturas({ version }) {
  const { universidadId } = useSesion();
  const [datos, setDatos] = useState(null);
  const [nueva, setNueva] = useState({ asignatura_id: "", carrera_id: "", semestre_carrera: "", tipo: "obligatoria" });
  const [edicion, setEdicion] = useState(null);
  const [aviso, avisar] = useAviso();

  const cargar = useCallback(async () => {
    const tabla = (nombre) => supabase.from(nombre).select("*").eq("universidad_id", universidadId);
    const resultados = await Promise.all([tabla("carreras").order("nombre"), tabla("asignaturas").order("codigo"), tabla("malla_curricular")]);
    const fallida = resultados.find((resultado) => resultado.error);
    if (fallida) throw fallida.error;
    const [carreras, asignaturas, malla] = resultados.map((resultado) => resultado.data || []);
    setDatos({ carreras, asignaturas, malla });
  }, [universidadId]);

  // `version` cambia cuando se crea, edita o elimina una asignatura en el catálogo de arriba.
  useEffect(() => {
    cargar().catch((error) => avisar(explicarError(error)));
  }, [cargar, avisar, version]);

  const cerrarEdicion = useCallback(() => setEdicion(null), []);
  if (!datos) return null;
  const { carreras, asignaturas, malla } = datos;
  const nombreCarrera = (id) => carreras.find((carrera) => carrera.id === id)?.nombre || "Carrera";
  const relacionesDe = (asignaturaId) =>
    malla.filter((m) => m.asignatura_id === asignaturaId).sort((a, b) => nombreCarrera(a.carrera_id).localeCompare(nombreCarrera(b.carrera_id), "es"));
  const filtro = (consulta, relacion) =>
    consulta.eq("carrera_id", relacion.carrera_id).eq("asignatura_id", relacion.asignatura_id).eq("universidad_id", universidadId).select("carrera_id");

  async function agregar(evento) {
    evento.preventDefault();
    const { error } = await supabase
      .from("malla_curricular")
      .insert({ ...nueva, semestre_carrera: Number(nueva.semestre_carrera), universidad_id: universidadId });
    if (error) return avisar(explicarError(error, YA_ASOCIADA));
    setNueva({ ...nueva, carrera_id: "", semestre_carrera: "" });
    await cargar();
    return avisar("Relación guardada. Los cursos de la asignatura ya aparecen en el horario de esa carrera.", "success");
  }

  async function actualizar() {
    try {
      exigirFilas(
        await filtro(
          supabase.from("malla_curricular").update({ semestre_carrera: Number(edicion.valores.semestre_carrera), tipo: edicion.valores.tipo }),
          edicion.relacion,
        ),
      );
      setEdicion(null);
      await cargar();
      avisar("Relación actualizada correctamente.", "success");
    } catch (error) {
      setEdicion((previa) => previa && { ...previa, error: explicarError(error) });
    }
  }

  async function quitar(relacion) {
    const mensaje =
      `¿Quieres quitar esta asignatura de ${nombreCarrera(relacion.carrera_id)}? Sus cursos dejarán de verse en el horario de esa carrera. ` +
      "Las clases ya programadas se conservan y siguen ocupando su sala y su profesor.";
    if (!window.confirm(mensaje)) return;
    try {
      exigirFilas(await filtro(supabase.from("malla_curricular").delete(), relacion));
      await cargar();
      avisar("Relación eliminada correctamente.", "success");
    } catch (error) {
      avisar(explicarError(error));
    }
  }

  return (
    <section className="tarjeta" id="carreras-de-asignatura">
      <h2 className="h5 mb-1">Carreras de cada asignatura</h2>
      <p className="text-secondary">
        Indica en qué carreras se cursa cada asignatura y en qué semestre. Se define una sola vez: todos los cursos de la asignatura usan esta relación.
      </p>
      <Aviso aviso={aviso} onCerrar={() => avisar(null)} />

      <form className="row g-3 mb-4" onSubmit={agregar}>
        <div className="col-md-3">
          <label className="form-label" htmlFor="mallaAsignatura">
            Asignatura
          </label>
          <select id="mallaAsignatura" className="form-select" required value={nueva.asignatura_id} onChange={(e) => setNueva({ ...nueva, asignatura_id: e.target.value })}>
            <option value="">Selecciona</option>
            {asignaturas.map((asignatura) => (
              <option key={asignatura.id} value={asignatura.id}>
                {asignatura.codigo} · {asignatura.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="col-md-3">
          <label className="form-label" htmlFor="mallaCarrera">
            Carrera
          </label>
          <select id="mallaCarrera" className="form-select" required value={nueva.carrera_id} onChange={(e) => setNueva({ ...nueva, carrera_id: e.target.value })}>
            <option value="">Selecciona</option>
            {carreras.map((carrera) => (
              <option key={carrera.id} value={carrera.id}>
                {carrera.nombre}
              </option>
            ))}
          </select>
        </div>
        <CamposRelacion valores={nueva} onCambio={setNueva} prefijo="malla-" />
        <div className="col-12">
          <button className="btn btn-primary" type="submit">
            Agregar a la carrera
          </button>
        </div>
      </form>

      {!asignaturas.length ? (
        <p className="text-secondary mb-0">Registra una asignatura para poder asociarla a carreras.</p>
      ) : (
        <div className="lista">
          {asignaturas.map((asignatura) => {
            const relaciones = relacionesDe(asignatura.id);
            return (
              <div key={asignatura.id} className="fila fila-alta">
                <div>
                  <strong>
                    {asignatura.codigo} · {asignatura.nombre}
                  </strong>
                  {!relaciones.length && <small>Sin carreras asignadas: sus cursos no aparecen en ningún horario.</small>}
                </div>
                <div className="relaciones">
                  {relaciones.map((relacion) => (
                    <span key={relacion.carrera_id} className="relacion">
                      <span>
                        {nombreCarrera(relacion.carrera_id)} · semestre {relacion.semestre_carrera} · {relacion.tipo}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-link"
                        onClick={() => setEdicion({ relacion, valores: { semestre_carrera: String(relacion.semestre_carrera), tipo: relacion.tipo }, error: "" })}
                      >
                        Editar
                      </button>
                      <button type="button" className="btn btn-sm btn-link text-danger" onClick={() => quitar(relacion)}>
                        Quitar
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {edicion && (
        <Modal
          titulo={`${asignaturas.find((a) => a.id === edicion.relacion.asignatura_id)?.nombre || "Asignatura"} en ${nombreCarrera(edicion.relacion.carrera_id)}`}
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
          <div className="row g-3 relacion-edicion">
            <CamposRelacion valores={edicion.valores} onCambio={(valores) => setEdicion({ ...edicion, valores, error: "" })} prefijo="editar-malla-" />
          </div>
          {edicion.error && (
            <p className="nota nota-error mt-3" role="alert">
              {edicion.error}
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}

export default function Asignaturas() {
  const [version, setVersion] = useState(0);
  return (
    <Catalogo tipo="asignaturas" onCambio={() => setVersion((n) => n + 1)}>
      <CarrerasDeAsignaturas version={version} />
    </Catalogo>
  );
}
