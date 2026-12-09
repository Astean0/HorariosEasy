import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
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
const porCodigo = (a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true });

/**
 * Catálogo de asignaturas con sus carreras en la misma fila.
 * Cada relación asignatura–carrera (malla_curricular) dice en qué semestre de la carrera se cursa;
 * todos los cursos de la asignatura la usan. El filtro por carrera muestra su plan ordenado por semestre.
 */
export default function Asignaturas() {
  const { universidadId } = useSesion();
  const [datos, setDatos] = useState({ carreras: [], malla: [] });
  const [carreraFiltro, setCarreraFiltro] = useState("");
  const [relacion, setRelacion] = useState(null); // { asignatura, original, valores, error }
  const [aviso, avisar] = useAviso();

  const cargar = useCallback(async () => {
    const tabla = (nombre) => supabase.from(nombre).select("*").eq("universidad_id", universidadId);
    const [carreras, malla] = await Promise.all([tabla("carreras").order("nombre"), tabla("malla_curricular")]);
    if (carreras.error || malla.error) throw carreras.error || malla.error;
    setDatos({ carreras: carreras.data || [], malla: malla.data || [] });
  }, [universidadId]);

  useEffect(() => {
    cargar().catch((error) => avisar(explicarError(error)));
  }, [cargar, avisar]);

  const { carreras, malla } = datos;
  const nombreCarrera = (id) => carreras.find((c) => c.id === id)?.nombre || "Carrera";
  const relacionesDe = (asignaturaId) =>
    malla.filter((m) => m.asignatura_id === asignaturaId).sort((a, b) => nombreCarrera(a.carrera_id).localeCompare(nombreCarrera(b.carrera_id), "es"));
  const nivelEn = (asignatura) => malla.find((m) => m.asignatura_id === asignatura.id && m.carrera_id === carreraFiltro)?.semestre_carrera;
  const cerrar = useCallback(() => setRelacion(null), []);

  function abrirNueva(asignatura) {
    const libres = carreras.filter((c) => !malla.some((m) => m.asignatura_id === asignatura.id && m.carrera_id === c.id));
    const preferida = libres.some((c) => c.id === carreraFiltro) ? carreraFiltro : "";
    setRelacion({ asignatura, original: null, error: "", valores: { carrera_id: preferida, semestre_carrera: "", tipo: "obligatoria" } });
  }

  async function guardar() {
    const { asignatura, original, valores } = relacion;
    const cambios = { semestre_carrera: Number(valores.semestre_carrera), tipo: valores.tipo };
    try {
      if (original) {
        exigirFilas(
          await supabase
            .from("malla_curricular")
            .update(cambios)
            .eq("carrera_id", original.carrera_id)
            .eq("asignatura_id", original.asignatura_id)
            .eq("universidad_id", universidadId)
            .select("carrera_id"),
        );
      } else {
        const { error } = await supabase
          .from("malla_curricular")
          .insert({ ...cambios, carrera_id: valores.carrera_id, asignatura_id: asignatura.id, universidad_id: universidadId });
        if (error) throw error;
      }
      setRelacion(null);
      await cargar();
      avisar(
        original
          ? "Relación actualizada correctamente."
          : `${asignatura.nombre} ahora se cursa en ${nombreCarrera(valores.carrera_id)}. Sus cursos ya aparecen en el horario de esa carrera.`,
        "success",
      );
    } catch (error) {
      setRelacion((previa) => previa && { ...previa, error: explicarError(error, YA_ASOCIADA) });
    }
  }

  async function quitar(asignatura, fila) {
    const mensaje =
      `¿Quieres quitar ${asignatura.nombre} de ${nombreCarrera(fila.carrera_id)}? Sus cursos dejarán de verse en el horario de esa carrera. ` +
      "Las clases ya programadas se conservan y siguen ocupando su sala y su profesor.";
    if (!window.confirm(mensaje)) return;
    try {
      exigirFilas(
        await supabase
          .from("malla_curricular")
          .delete()
          .eq("carrera_id", fila.carrera_id)
          .eq("asignatura_id", fila.asignatura_id)
          .eq("universidad_id", universidadId)
          .select("carrera_id"),
      );
      await cargar();
      avisar("Relación eliminada correctamente.", "success");
    } catch (error) {
      avisar(explicarError(error));
    }
  }

  const vista = {
    cabecera: (
      <select
        className="form-select form-select-sm w-auto"
        aria-label="Ver el plan de una carrera"
        value={carreraFiltro}
        onChange={(evento) => setCarreraFiltro(evento.target.value)}
      >
        <option value="">Todas las asignaturas</option>
        {carreras.map((carrera) => (
          <option key={carrera.id} value={carrera.id}>
            Plan de {carrera.nombre}
          </option>
        ))}
      </select>
    ),
    encima: <Aviso aviso={aviso} onCerrar={() => avisar(null)} />,
    filtrar: carreraFiltro
      ? (filas) => filas.filter((fila) => nivelEn(fila)).sort((a, b) => nivelEn(a) - nivelEn(b) || porCodigo(a, b))
      : undefined,
    grupo: carreraFiltro ? (fila) => (nivelEn(fila) ? `Semestre ${nivelEn(fila)}` : "") : undefined,
    vacio: "Esta carrera todavía no tiene asignaturas. Quita el filtro y usa «+ Agregar carrera» en cada asignatura.",
    debajo: (asignatura) => {
      const filas = relacionesDe(asignatura.id);
      const quedanCarreras = filas.length < carreras.length;
      return (
        <div className="relaciones-fila">
          {filas.map((fila) => (
            <span key={fila.carrera_id} className={`relacion${fila.carrera_id === carreraFiltro ? " relacion-destacada" : ""}`}>
              <span>
                {nombreCarrera(fila.carrera_id)} · semestre {fila.semestre_carrera} · {fila.tipo}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-link"
                onClick={() =>
                  setRelacion({ asignatura, original: fila, error: "", valores: { carrera_id: fila.carrera_id, semestre_carrera: String(fila.semestre_carrera), tipo: fila.tipo } })
                }
              >
                Editar
              </button>
              <button type="button" className="btn btn-sm btn-link text-danger" onClick={() => quitar(asignatura, fila)}>
                Quitar
              </button>
            </span>
          ))}
          {!filas.length && <span className="relacion-vacia">Sin carreras: sus cursos no aparecen en ningún horario.</span>}
          {quedanCarreras && (
            <button type="button" className="btn btn-sm btn-link agregar-carrera" onClick={() => abrirNueva(asignatura)}>
              + Agregar carrera
            </button>
          )}
        </div>
      );
    },
  };

  const libres = relacion
    ? carreras.filter((c) => !malla.some((m) => m.asignatura_id === relacion.asignatura.id && m.carrera_id === c.id))
    : [];
  const cambiar = (campos) => setRelacion((previa) => ({ ...previa, error: "", valores: { ...previa.valores, ...campos } }));

  return (
    <Catalogo tipo="asignaturas" vista={vista} onCambio={() => cargar().catch((error) => avisar(explicarError(error)))}>
      {!carreras.length && (
        <p className="nota nota-info">
          Para indicar en qué carreras se cursa cada asignatura, primero registra una carrera en <Link to="/carreras">Carreras</Link>.
        </p>
      )}
      {relacion && (
        <Modal
          titulo={`${relacion.original ? "Editar carrera" : "Agregar carrera"} · ${relacion.asignatura.codigo} ${relacion.asignatura.nombre}`}
          onCerrar={cerrar}
          onSubmit={guardar}
          pie={
            <>
              <button type="button" className="btn btn-outline-secondary" onClick={cerrar}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                {relacion.original ? "Guardar cambios" : "Agregar"}
              </button>
            </>
          }
        >
          <div className="mb-3">
            <label className="form-label" htmlFor="relacionCarrera">
              Carrera
            </label>
            {relacion.original ? (
              <input id="relacionCarrera" className="form-control" value={nombreCarrera(relacion.original.carrera_id)} readOnly />
            ) : (
              <select id="relacionCarrera" className="form-select" required value={relacion.valores.carrera_id} onChange={(e) => cambiar({ carrera_id: e.target.value })}>
                <option value="">Selecciona una carrera</option>
                {libres.map((carrera) => (
                  <option key={carrera.id} value={carrera.id}>
                    {carrera.nombre}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="row g-3">
            <div className="col-6">
              <label className="form-label" htmlFor="relacionNivel">
                Semestre de la carrera
              </label>
              <input
                id="relacionNivel"
                className="form-control"
                type="number"
                min="1"
                max="14"
                step="1"
                required
                value={relacion.valores.semestre_carrera}
                onChange={(e) => cambiar({ semestre_carrera: e.target.value })}
              />
            </div>
            <div className="col-6">
              <label className="form-label" htmlFor="relacionTipo">
                Tipo
              </label>
              <select id="relacionTipo" className="form-select" value={relacion.valores.tipo} onChange={(e) => cambiar({ tipo: e.target.value })}>
                {TIPOS_MALLA.map(([valor, etiqueta]) => (
                  <option key={valor} value={valor}>
                    {etiqueta}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="form-text mb-0 mt-3">Se define una sola vez: todos los cursos de la asignatura usan esta relación.</p>
          {relacion.error && (
            <p className="nota nota-error mt-3" role="alert">
              {relacion.error}
            </p>
          )}
        </Modal>
      )}
    </Catalogo>
  );
}
