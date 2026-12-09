import { Fragment, useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { exigirFilas, explicarError } from "../lib/errores.js";
import { useSesion } from "../contexto/Sesion.jsx";
import Aviso, { useAviso } from "../componentes/Aviso.jsx";
import Modal from "../componentes/Modal.jsx";

const EN_USO = { "23503": "No se puede eliminar porque está en uso en cursos o clases programadas. Quita primero esas referencias." };

async function contar(tabla, columna, valor) {
  const { count, error } = await supabase.from(tabla).select("*", { count: "exact", head: true }).eq(columna, valor);
  if (error) throw error;
  return count || 0;
}

// Cada catálogo se describe con datos; el componente es el mismo para todos.
// Los campos opcionales siguen el esquema: solo son obligatorios los NOT NULL.
const DEFINICIONES = {
  carreras: {
    tabla: "carreras",
    titulo: "Carreras",
    singular: "carrera",
    descripcion: "Programas académicos de la universidad.",
    orden: "nombre",
    campos: [
      { nombre: "nombre", etiqueta: "Nombre", requerido: true },
      { nombre: "codigo", etiqueta: "Código" },
    ],
    principal: (f) => f.nombre,
    detalle: (f) => f.codigo,
    confirmar: async () => "Se quitarán sus relaciones con asignaturas. Las asignaturas, los cursos y las clases programadas se conservan.",
    duplicado: "Ya existe una carrera con ese nombre.",
  },
  asignaturas: {
    tabla: "asignaturas",
    titulo: "Asignaturas",
    singular: "asignatura",
    descripcion: "Catálogo de materias, compartido entre carreras.",
    orden: "codigo",
    campos: [
      { nombre: "codigo", etiqueta: "Código", requerido: true },
      { nombre: "nombre", etiqueta: "Nombre", requerido: true },
      { nombre: "horas_semanales", etiqueta: "Horas semanales", tipo: "number", requerido: true, min: 1, max: 40 },
      { nombre: "creditos", etiqueta: "Créditos", tipo: "number", min: 1 },
    ],
    principal: (f) => `${f.codigo} · ${f.nombre}`,
    detalle: (f) => [`${f.horas_semanales} h semanales`, f.creditos && `${f.creditos} créditos`].filter(Boolean).join(" · "),
    confirmar: async (fila) => {
      const cursos = await contar("cursos", "asignatura_id", fila.id);
      return cursos
        ? `Se eliminarán también ${cursos} curso(s) de esta asignatura, con todas sus clases programadas, y sus relaciones con carreras.`
        : "Se quitarán también sus relaciones con carreras.";
    },
    duplicado: "Ya existe una asignatura con ese código.",
  },
  profesores: {
    tabla: "profesores",
    titulo: "Profesores",
    singular: "profesor",
    descripcion: "Docentes y su máximo de horas semanales.",
    orden: "nombre",
    campos: [
      { nombre: "nombre", etiqueta: "Nombre", requerido: true },
      { nombre: "correo", etiqueta: "Correo", tipo: "email" },
      { nombre: "horas_maximas_semanales", etiqueta: "Horas máximas semanales", tipo: "number", requerido: true, min: 1, max: 45, inicial: "20" },
    ],
    principal: (f) => f.nombre,
    detalle: (f) => [f.correo, `máximo ${f.horas_maximas_semanales} h semanales`].filter(Boolean).join(" · "),
    confirmar: async () => "",
  },
  salas: {
    tabla: "aulas",
    titulo: "Salas",
    singular: "sala",
    descripcion: "Salas, su capacidad y su equipamiento.",
    orden: "nombre",
    campos: [
      { nombre: "nombre", etiqueta: "Nombre", requerido: true },
      { nombre: "capacidad", etiqueta: "Capacidad", tipo: "number", requerido: true, min: 1 },
      { nombre: "equipamiento", etiqueta: "Equipamiento (separado por comas)", tipo: "lista" },
    ],
    principal: (f) => f.nombre,
    detalle: (f) => [`capacidad ${f.capacidad}`, ...(f.equipamiento || [])].join(" · "),
    confirmar: async () => "",
    duplicado: "Ya existe una sala con ese nombre.",
  },
};

const enBlanco = (definicion) => Object.fromEntries(definicion.campos.map((campo) => [campo.nombre, campo.inicial || ""]));
const desdeFila = (definicion, fila) =>
  Object.fromEntries(
    definicion.campos.map((campo) => {
      const valor = fila[campo.nombre];
      return [campo.nombre, Array.isArray(valor) ? valor.join(", ") : String(valor ?? "")];
    }),
  );
/** Convierte los textos del formulario a los tipos de la base; un opcional vacío se guarda como null. */
const aDatos = (definicion, valores) =>
  Object.fromEntries(
    definicion.campos.map((campo) => {
      const texto = valores[campo.nombre].trim();
      if (campo.tipo === "lista") return [campo.nombre, texto.split(",").map((parte) => parte.trim()).filter(Boolean)];
      if (!texto) return [campo.nombre, null];
      return [campo.nombre, campo.tipo === "number" ? Number(texto) : texto];
    }),
  );

function Campos({ definicion, valores, onCambio, prefijo }) {
  return definicion.campos.map((campo) => (
    <div key={campo.nombre} className="col-md-6">
      <label className="form-label" htmlFor={prefijo + campo.nombre}>
        {campo.etiqueta}
        {!campo.requerido && <span className="opcional"> (opcional)</span>}
      </label>
      <input
        id={prefijo + campo.nombre}
        className="form-control"
        type={campo.tipo === "number" || campo.tipo === "email" ? campo.tipo : "text"}
        required={campo.requerido}
        min={campo.min}
        max={campo.max}
        step={campo.tipo === "number" ? 1 : undefined}
        value={valores[campo.nombre]}
        onChange={(evento) => onCambio({ ...valores, [campo.nombre]: evento.target.value })}
      />
    </div>
  ));
}

/**
 * Página de un catálogo (carreras, asignaturas, profesores o salas): alta, lista, edición y eliminación.
 * `vista` permite ampliar el listado: { cabecera, encima, filtrar(filas), grupo(fila), debajo(fila), vacio }.
 */
export default function Catalogo({ tipo, onCambio, vista, children }) {
  const definicion = DEFINICIONES[tipo];
  const { universidadId } = useSesion();
  const [filas, setFilas] = useState(null);
  const [nuevo, setNuevo] = useState(() => enBlanco(definicion));
  const [edicion, setEdicion] = useState(null); // { id, valores, error }
  const [aviso, avisar] = useAviso();
  const errores = { "23505": definicion.duplicado };

  const cargar = useCallback(async () => {
    const resultado = await supabase.from(definicion.tabla).select("*").eq("universidad_id", universidadId).order(definicion.orden);
    if (resultado.error) throw resultado.error;
    setFilas(resultado.data || []);
  }, [definicion, universidadId]);

  useEffect(() => {
    cargar().catch((error) => avisar(explicarError(error)));
  }, [cargar, avisar]);

  async function despues(mensaje) {
    await cargar();
    onCambio?.();
    avisar(mensaje, "success");
  }

  async function crear(evento) {
    evento.preventDefault();
    const { error } = await supabase.from(definicion.tabla).insert({ ...aDatos(definicion, nuevo), universidad_id: universidadId });
    if (error) return avisar(explicarError(error, errores));
    setNuevo(enBlanco(definicion));
    return despues("Registro guardado correctamente.");
  }

  async function actualizar() {
    try {
      exigirFilas(
        await supabase.from(definicion.tabla).update(aDatos(definicion, edicion.valores)).eq("id", edicion.id).eq("universidad_id", universidadId).select("id"),
      );
      setEdicion(null);
      await despues("Registro actualizado correctamente.");
    } catch (error) {
      setEdicion((previa) => previa && { ...previa, error: explicarError(error, errores) });
    }
  }

  async function eliminar(fila) {
    try {
      const consecuencia = await definicion.confirmar(fila);
      if (!window.confirm(`¿Quieres eliminar «${definicion.principal(fila)}»? ${consecuencia}`.trim())) return;
      exigirFilas(await supabase.from(definicion.tabla).delete().eq("id", fila.id).eq("universidad_id", universidadId).select("id"));
      await despues("Registro eliminado correctamente.");
    } catch (error) {
      avisar(explicarError(error, EN_USO));
    }
  }

  const cerrarEdicion = useCallback(() => setEdicion(null), []);
  const visibles = filas && (vista?.filtrar ? vista.filtrar(filas) : filas);

  return (
    <>
      <header className="encabezado">
        <div>
          <p className="sobretitulo">Datos académicos</p>
          <h1 className="h3 mb-1">{definicion.titulo}</h1>
          <p className="text-secondary mb-0">{definicion.descripcion}</p>
        </div>
      </header>

      <Aviso aviso={aviso} onCerrar={() => avisar(null)} />

      <section className="tarjeta">
        <h2 className="h6 mb-3">Agregar {definicion.singular}</h2>
        <form className="row g-3" onSubmit={crear}>
          <Campos definicion={definicion} valores={nuevo} onCambio={setNuevo} prefijo="nuevo-" />
          <div className="col-12">
            <button className="btn btn-primary" type="submit">
              Guardar {definicion.singular}
            </button>
          </div>
        </form>
      </section>

      <section className="tarjeta">
        <div className="lista-cabecera">
          <h2 className="h6 mb-0">
            {definicion.titulo} registrad{tipo === "profesores" ? "os" : "as"}
            {visibles && <span className="contador">{visibles.length}</span>}
          </h2>
          {vista?.cabecera}
        </div>
        {vista?.encima}
        {!filas ? (
          <p className="text-secondary mb-0">Cargando…</p>
        ) : !filas.length ? (
          <p className="text-secondary mb-0">No hay registros todavía. Agrega el primero con el formulario.</p>
        ) : !visibles.length ? (
          <p className="text-secondary mb-0">{vista?.vacio || "No hay registros que coincidan."}</p>
        ) : (
          <div className="lista">
            {visibles.map((fila, indice) => (
              <Fragment key={fila.id}>
                {vista?.grupo && vista.grupo(fila) !== vista.grupo(visibles[indice - 1] || {}) && <h3 className="lista-grupo">{vista.grupo(fila)}</h3>}
              <div className={vista?.debajo ? "fila fila-alta" : "fila"}>
                <div>
                  <strong>{definicion.principal(fila)}</strong>
                  <small>{definicion.detalle(fila)}</small>
                  {vista?.debajo?.(fila)}
                </div>
                <div className="acciones">
                  <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setEdicion({ id: fila.id, valores: desdeFila(definicion, fila), error: "" })}>
                    Editar
                  </button>
                  <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => eliminar(fila)}>
                    Eliminar
                  </button>
                </div>
              </div>
              </Fragment>
            ))}
          </div>
        )}
      </section>

      {children}

      {edicion && (
        <Modal
          titulo={`Editar ${definicion.singular}`}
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
            <Campos definicion={definicion} valores={edicion.valores} onCambio={(valores) => setEdicion({ ...edicion, valores, error: "" })} prefijo="editar-" />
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
