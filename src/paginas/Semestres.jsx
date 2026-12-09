import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { exigirFilas, explicarError } from "../lib/errores.js";
import { cargarReservas } from "../lib/reservas.js";
import { etiquetaDia, hhmm, primerCruceDeRecursos, semestresDelPeriodo } from "../lib/horario.js";
import { useSesion } from "../contexto/Sesion.jsx";
import Aviso, { useAviso } from "../componentes/Aviso.jsx";
import Modal from "../componentes/Modal.jsx";

const ERRORES = {
  "23505": "Ya existe un semestre con ese nombre. Usa un nombre distinto, por ejemplo «2026-1 repitentes».",
  "23514": "Revisa los valores: el año debe ser 2000 o posterior, el número 1 o 2, y la fecha de inicio anterior a la de término.",
};
const EN_BLANCO = { nombre: "", anio: String(new Date().getFullYear()), numero: "1", fecha_inicio: "", fecha_fin: "" };

const aDatos = (valores) => ({
  nombre: valores.nombre.trim(),
  anio: Number(valores.anio),
  numero: Number(valores.numero),
  fecha_inicio: valores.fecha_inicio || null,
  fecha_fin: valores.fecha_fin || null,
});

function validar(valores) {
  if (!valores.nombre.trim()) return "Escribe un nombre para el semestre.";
  if (valores.fecha_inicio && valores.fecha_fin && valores.fecha_inicio >= valores.fecha_fin) {
    return "La fecha de inicio debe ser anterior a la fecha de término.";
  }
  return "";
}

function Campos({ valores, onCambio, prefijo }) {
  const campo = (nombre) => ({
    id: prefijo + nombre,
    value: valores[nombre],
    onChange: (evento) => onCambio({ ...valores, [nombre]: evento.target.value }),
  });
  return (
    <>
      <div className="col-md-6">
        <label className="form-label" htmlFor={`${prefijo}nombre`}>
          Nombre
        </label>
        <input className="form-control" type="text" required placeholder="2026-1" {...campo("nombre")} />
      </div>
      <div className="col-6 col-md-3">
        <label className="form-label" htmlFor={`${prefijo}anio`}>
          Año
        </label>
        <input className="form-control" type="number" min="2000" step="1" required {...campo("anio")} />
      </div>
      <div className="col-6 col-md-3">
        <label className="form-label" htmlFor={`${prefijo}numero`}>
          Número
        </label>
        <select className="form-select" {...campo("numero")}>
          <option value="1">1</option>
          <option value="2">2</option>
        </select>
      </div>
      <div className="col-6">
        <label className="form-label" htmlFor={`${prefijo}fecha_inicio`}>
          Inicio <span className="opcional">(opcional)</span>
        </label>
        <input className="form-control" type="date" {...campo("fecha_inicio")} />
      </div>
      <div className="col-6">
        <label className="form-label" htmlFor={`${prefijo}fecha_fin`}>
          Término <span className="opcional">(opcional)</span>
        </label>
        <input className="form-control" type="date" {...campo("fecha_fin")} />
      </div>
    </>
  );
}

export default function Semestres() {
  const { universidadId } = useSesion();
  const [semestres, setSemestres] = useState(null);
  const [cursosPorSemestre, setCursosPorSemestre] = useState(new Map());
  const [nuevo, setNuevo] = useState(EN_BLANCO);
  const [origen, setOrigen] = useState("");
  const [edicion, setEdicion] = useState(null);
  const [aviso, avisar] = useAviso();

  const cargar = useCallback(async () => {
    const [lista, cursos] = await Promise.all([
      supabase.from("semestres").select("*").eq("universidad_id", universidadId).order("anio", { ascending: false }).order("numero").order("nombre"),
      supabase.from("cursos").select("semestre_id").eq("universidad_id", universidadId),
    ]);
    if (lista.error || cursos.error) throw lista.error || cursos.error;
    const conteo = new Map();
    for (const curso of cursos.data || []) conteo.set(curso.semestre_id, (conteo.get(curso.semestre_id) || 0) + 1);
    setCursosPorSemestre(conteo);
    setSemestres(lista.data || []);
  }, [universidadId]);

  useEffect(() => {
    cargar().catch((error) => avisar(explicarError(error)));
  }, [cargar, avisar]);

  async function crear(evento) {
    evento.preventDefault();
    const problema = validar(nuevo);
    if (problema) return avisar(problema);
    // La función crea el semestre y copia los cursos del origen en una sola transacción.
    const { error } = await supabase.rpc("crear_semestre", { datos: aDatos(nuevo), universidad: universidadId, origen: origen || null });
    if (error) return avisar(explicarError(error, ERRORES));
    const copiados = origen ? cursosPorSemestre.get(origen) || 0 : 0;
    setNuevo(EN_BLANCO);
    setOrigen("");
    await cargar();
    return avisar(
      origen ? `Semestre creado con ${copiados} curso(s) copiados. Su horario comienza vacío.` : "Semestre creado correctamente.",
      "success",
    );
  }

  /**
   * Cambiar año o número mueve el semestre a otro grupo de disponibilidad.
   * Si sus clases chocan con las de ese grupo en sala o profesor, no se permite.
   */
  async function cruceAlCambiarPeriodo(semestre, datos) {
    const destino = semestresDelPeriodo(semestres, datos.anio, datos.numero).filter((s) => s.id !== semestre.id);
    if (!destino.length) return "";
    const [propias, otras] = await Promise.all([cargarReservas(universidadId, [semestre.id]), cargarReservas(universidadId, destino.map((s) => s.id))]);
    const cursosPorId = new Map([...propias.cursos, ...otras.cursos].map((curso) => [curso.id, curso]));
    const cruce = primerCruceDeRecursos(propias.bloques, otras.bloques, cursosPorId);
    if (!cruce) return "";
    const otroSemestre = destino.find((s) => s.id === cursosPorId.get(cruce.otro.curso_id)?.semestre_id);
    return (
      `No se puede cambiar a ${datos.anio}-${datos.numero}: una clase de este semestre usa ${cruce.recurso === "sala" ? "la misma sala" : "el mismo profesor"} ` +
      `que otra de «${otroSemestre?.nombre}» el ${etiquetaDia(cruce.otro.dia).toLowerCase()} de ${hhmm(cruce.otro.hora_inicio)} a ${hhmm(cruce.otro.hora_fin)}. ` +
      "Mueve una de las dos clases antes de cambiar el período."
    );
  }

  async function actualizar() {
    const { semestre, valores } = edicion;
    const datos = aDatos(valores);
    try {
      let problema = validar(valores);
      if (!problema && (datos.anio !== semestre.anio || datos.numero !== semestre.numero)) problema = await cruceAlCambiarPeriodo(semestre, datos);
      if (problema) return setEdicion({ ...edicion, error: problema });
      exigirFilas(await supabase.from("semestres").update(datos).eq("id", semestre.id).eq("universidad_id", universidadId).select("id"));
      setEdicion(null);
      await cargar();
      return avisar("Semestre actualizado correctamente.", "success");
    } catch (error) {
      return setEdicion((previa) => previa && { ...previa, error: explicarError(error, ERRORES) });
    }
  }

  async function eliminar(semestre) {
    const cursos = cursosPorSemestre.get(semestre.id) || 0;
    const consecuencia = cursos ? `Se eliminarán sus ${cursos} curso(s) y todas sus clases programadas.` : "No tiene cursos.";
    if (!window.confirm(`¿Quieres eliminar el semestre «${semestre.nombre}»? ${consecuencia}`)) return;
    try {
      exigirFilas(await supabase.from("semestres").delete().eq("id", semestre.id).eq("universidad_id", universidadId).select("id"));
      await cargar();
      avisar(`Semestre «${semestre.nombre}» eliminado.`, "success");
    } catch (error) {
      avisar(explicarError(error));
    }
  }

  const cerrarEdicion = useCallback(() => setEdicion(null), []);

  return (
    <>
      <header className="encabezado">
        <div>
          <p className="sobretitulo">Períodos de oferta</p>
          <h1 className="h3 mb-1">Semestres académicos</h1>
          <p className="text-secondary mb-0">
            Los semestres con el mismo año y número comparten la disponibilidad de salas y profesores, aunque tengan nombres distintos.
          </p>
        </div>
      </header>

      <Aviso aviso={aviso} onCerrar={() => avisar(null)} />

      <section className="tarjeta">
        <h2 className="h6 mb-3">Nuevo semestre</h2>
        <form className="row g-3" onSubmit={crear}>
          <Campos valores={nuevo} onCambio={setNuevo} prefijo="nuevo-" />
          <div className="col-12">
            <label className="form-label" htmlFor="origen">
              Copiar cursos desde
            </label>
            <select id="origen" className="form-select" value={origen} onChange={(e) => setOrigen(e.target.value)}>
              <option value="">Comenzar sin cursos</option>
              {(semestres || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre} · {cursosPorSemestre.get(s.id) || 0} curso(s)
                </option>
              ))}
            </select>
            <p className="form-text mb-0">Se copian asignatura, profesor, número de curso y cupos. Las clases programadas no se copian.</p>
          </div>
          <div className="col-12">
            <button className="btn btn-primary" type="submit">
              Crear semestre
            </button>
          </div>
        </form>
      </section>

      <section className="tarjeta">
        <h2 className="h6 mb-3">
          Semestres registrados
          {semestres && <span className="contador">{semestres.length}</span>}
        </h2>
        {!semestres ? (
          <p className="text-secondary mb-0">Cargando…</p>
        ) : !semestres.length ? (
          <p className="text-secondary mb-0">No hay semestres todavía.</p>
        ) : (
          <div className="lista">
            {semestres.map((semestre) => (
              <div key={semestre.id} className="fila">
                <div>
                  <strong>{semestre.nombre}</strong>
                  <small>
                    {semestre.anio}-{semestre.numero} · {cursosPorSemestre.get(semestre.id) || 0} curso(s)
                    {semestre.fecha_inicio && ` · desde ${semestre.fecha_inicio}`}
                    {semestre.fecha_fin && ` hasta ${semestre.fecha_fin}`}
                  </small>
                </div>
                <div className="acciones">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary"
                    onClick={() =>
                      setEdicion({
                        semestre,
                        error: "",
                        valores: {
                          nombre: semestre.nombre,
                          anio: String(semestre.anio),
                          numero: String(semestre.numero),
                          fecha_inicio: semestre.fecha_inicio || "",
                          fecha_fin: semestre.fecha_fin || "",
                        },
                      })
                    }
                  >
                    Editar
                  </button>
                  <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => eliminar(semestre)}>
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
          titulo="Editar semestre"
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
          <div className="row g-3">
            <Campos valores={edicion.valores} onCambio={(valores) => setEdicion({ ...edicion, valores, error: "" })} prefijo="editar-" />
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
