import { useMemo, useState } from "react";
import Modal from "./Modal.jsx";
import { supabase } from "../lib/supabase.js";
import { exigirFilas, explicarError } from "../lib/errores.js";
import { DIAS, TIPOS, TRAMOS, aMinutos, duracion, etiquetaDia, hhmm, horasTexto, ocupacion } from "../lib/horario.js";

const ERRORES_BLOQUE = { "23503": "El curso o la sala ya no existen. Recarga la página." };

/**
 * Formulario para crear, mover, editar o eliminar una clase programada.
 * `editor` es { dia, inicio, fin } para una clase nueva o { bloque } para una existente.
 * Las salas y los cursos con profesor ocupado se muestran deshabilitados y con su motivo.
 */
export default function EditorBloque({ editor, visibles, aulas, indices, bloques, cursosPorId, minutos, describir, carrera, malla, onCerrar, onCambio }) {
  const original = editor.bloque || null;
  // Una clase pertenece al curso, no a la carrera: se ve en todas las carreras de su asignatura.
  const asignaturaOriginal = original && indices.asignaturas.get(cursosPorId.get(original.curso_id)?.asignatura_id);
  const carrerasDeLaClase = asignaturaOriginal
    ? malla
        .filter((m) => m.asignatura_id === asignaturaOriginal.id)
        .map((m) => ({ ...m, nombre: indices.carreras.get(m.carrera_id)?.nombre || "Carrera" }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
    : [];
  const otrasCarreras = carrerasDeLaClase.filter((m) => m.carrera_id !== carrera?.id);
  const listaCarreras = (lista) => lista.map((m) => `${m.nombre} (semestre ${m.semestre_carrera})`).join(", ");
  const [form, setForm] = useState(() =>
    original
      ? {
          cursoId: original.curso_id,
          aulaId: original.aula_id,
          tipo: original.tipo,
          dia: original.dia,
          inicio: hhmm(original.hora_inicio),
          fin: hhmm(original.hora_fin),
        }
      : { cursoId: "", aulaId: "", tipo: "catedra", dia: editor.dia, inicio: editor.inicio, fin: editor.fin },
  );
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const cambiar = (campos) => {
    setForm((previo) => ({ ...previo, ...campos }));
    setError("");
  };

  // Disponibilidad: todas las reservas del período en este tramo, sin contar el bloque que se edita.
  const reservado = useMemo(
    () =>
      ocupacion({
        bloques,
        cursosPorId,
        tramo: { dia: form.dia, hora_inicio: form.inicio, hora_fin: form.fin },
        excluirBloqueId: original?.id,
      }),
    [bloques, cursosPorId, form.dia, form.inicio, form.fin, original],
  );

  const motivoCurso = (curso) => {
    if (!curso.profesor_id) return "Falta asignar profesor";
    const bloque = reservado.profesores.get(curso.profesor_id);
    return bloque ? `Profesor ocupado: ${describir(bloque)}` : "";
  };
  const motivoSala = (sala) => {
    const bloque = reservado.salas.get(sala.id);
    return bloque ? `Ocupada: ${describir(bloque)}` : "";
  };
  // Las opciones disponibles van primero; el orden original se conserva dentro de cada grupo.
  const conMotivo = (lista, motivo) =>
    lista.map((item) => ({ item, motivo: motivo(item) })).sort((a, b) => Boolean(a.motivo) - Boolean(b.motivo));
  const opcionesCurso = conMotivo(visibles, motivoCurso);
  const opcionesSala = conMotivo(aulas, motivoSala);

  const curso = visibles.find((c) => c.id === form.cursoId);
  const sala = aulas.find((a) => a.id === form.aulaId);
  const bloqueo = (curso && motivoCurso(curso)) || (sala && motivoSala(sala)) || "";

  // Avisos: informan, pero no impiden guardar.
  const avisos = [];
  if (curso && sala && curso.cupos > sala.capacidad) {
    avisos.push(`El curso tiene ${curso.cupos} cupos y la sala tiene capacidad para ${sala.capacidad}. Puedes guardar igualmente.`);
  }
  const profesor = curso && indices.profesores.get(curso.profesor_id);
  if (profesor) {
    let total = (minutos.get(profesor.id) || 0) + aMinutos(form.fin) - aMinutos(form.inicio);
    if (original && cursosPorId.get(original.curso_id)?.profesor_id === profesor.id) total -= duracion(original);
    if (total > profesor.horas_maximas_semanales * 60) {
      avisos.push(
        `Con esta clase, ${profesor.nombre} quedaría con ${horasTexto(total)} h semanales y su máximo es ${profesor.horas_maximas_semanales} h. Puedes guardar igualmente.`,
      );
    }
  }

  const tramoActual = `${form.inicio}-${form.fin}`;
  const tramos = TRAMOS.map((t) => `${t.inicio}-${t.fin}`);
  if (!tramos.includes(tramoActual)) tramos.unshift(tramoActual); // bloque antiguo con horas fuera de los tramos

  async function ejecutar(consulta, mensaje, cambioMalla = false) {
    setOcupado(true);
    try {
      exigirFilas(await consulta);
      onCambio(mensaje, cambioMalla);
    } catch (fallo) {
      setError(explicarError(fallo, ERRORES_BLOQUE));
      onCambio(null); // vuelve a cargar las reservas: puede que otra persona haya ocupado el tramo
    } finally {
      setOcupado(false);
    }
  }

  function guardar() {
    if (bloqueo) {
      setError(`No se puede guardar. ${bloqueo}`);
      return;
    }
    const datos = { curso_id: form.cursoId, aula_id: form.aulaId, dia: form.dia, hora_inicio: form.inicio, hora_fin: form.fin, tipo: form.tipo };
    const tabla = supabase.from("bloques_horario");
    ejecutar(
      original ? tabla.update(datos).eq("id", original.id).select("id") : tabla.insert(datos).select("id"),
      "Clase guardada correctamente.",
    );
  }

  function eliminar() {
    const alcance = otrasCarreras.length
      ? `La clase se eliminará para TODAS las carreras donde se ve: ${listaCarreras(carrerasDeLaClase)}. ` +
        `Si solo quieres sacarla del horario de ${carrera.nombre}, cancela y usa «Quitar de ${carrera.nombre}».\n\n`
      : "";
    if (!window.confirm(`${alcance}¿Quieres eliminar esta clase? La sala y el profesor quedarán libres en ese tramo.`)) return;
    ejecutar(supabase.from("bloques_horario").delete().eq("id", original.id).select("id"), "Clase eliminada.");
  }

  /** Saca la asignatura del plan de la carrera actual; sus clases siguen existiendo para las demás carreras. */
  function quitarDeCarrera() {
    const mensaje =
      `Se quitará ${asignaturaOriginal.nombre} del plan de ${carrera.nombre}. Sus cursos dejarán de aparecer en el horario de ${carrera.nombre} ` +
      `en todos los semestres académicos.\n\nLas clases NO se borran: siguen en ${listaCarreras(otrasCarreras) || "el sistema"} ` +
      "y siguen ocupando su sala y su profesor. Puedes volver a agregarla desde Asignaturas.\n\n¿Continuar?";
    if (!window.confirm(mensaje)) return;
    ejecutar(
      supabase
        .from("malla_curricular")
        .delete()
        .eq("carrera_id", carrera.id)
        .eq("asignatura_id", asignaturaOriginal.id)
        .select("carrera_id"),
      `${asignaturaOriginal.nombre} ya no está en el plan de ${carrera.nombre}. Sus clases se conservan en las demás carreras.`,
      true,
    );
  }

  const titulo = original ? "Editar clase" : `Nueva clase · ${etiquetaDia(form.dia)} ${form.inicio}–${form.fin}`;

  return (
    <Modal
      titulo={titulo}
      onCerrar={onCerrar}
      onSubmit={guardar}
      pie={
        <>
          {original && (
            <div className="d-flex flex-wrap gap-2 me-auto">
              <button type="button" className="btn btn-outline-danger" disabled={ocupado} onClick={eliminar}>
                Eliminar clase
              </button>
              {otrasCarreras.length > 0 && carrerasDeLaClase.some((m) => m.carrera_id === carrera?.id) && (
                <button type="button" className="btn btn-outline-secondary" disabled={ocupado} onClick={quitarDeCarrera}>
                  Quitar de {carrera.nombre}
                </button>
              )}
            </div>
          )}
          <button type="button" className="btn btn-outline-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={ocupado}>
            {original ? "Guardar cambios" : "Agregar clase"}
          </button>
        </>
      }
    >
      {original && otrasCarreras.length > 0 && (
        <p className="nota nota-info">
          Esta clase es compartida: también aparece en {listaCarreras(otrasCarreras)}. Los cambios y la eliminación afectan a todas esas carreras.
        </p>
      )}
      {original && (
        <div className="row g-2 mb-3">
          <div className="col-6">
            <label className="form-label" htmlFor="bloqueDia">
              Día
            </label>
            <select id="bloqueDia" className="form-select" value={form.dia} onChange={(e) => cambiar({ dia: e.target.value })}>
              {DIAS.map(([valor, etiqueta]) => (
                <option key={valor} value={valor}>
                  {etiqueta}
                </option>
              ))}
            </select>
          </div>
          <div className="col-6">
            <label className="form-label" htmlFor="bloqueTramo">
              Tramo
            </label>
            <select
              id="bloqueTramo"
              className="form-select"
              value={tramoActual}
              onChange={(e) => {
                const [inicio, fin] = e.target.value.split("-");
                cambiar({ inicio, fin });
              }}
            >
              {tramos.map((tramo) => (
                <option key={tramo} value={tramo}>
                  {tramo.replace("-", "–")}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="mb-3">
        <label className="form-label" htmlFor="bloqueCurso">
          Curso
        </label>
        <select id="bloqueCurso" className="form-select" required value={form.cursoId} onChange={(e) => cambiar({ cursoId: e.target.value })}>
          <option value="">Selecciona un curso</option>
          {opcionesCurso.map(({ item, motivo }) => (
            <option key={item.id} value={item.id} disabled={Boolean(motivo)}>
              {[
                indices.asignaturas.get(item.asignatura_id)?.nombre,
                `Curso ${item.numero_curso}`,
                indices.profesores.get(item.profesor_id)?.nombre || "Sin profesor",
              ].join(" · ")}
              {motivo && ` — ${motivo}`}
            </option>
          ))}
        </select>
        {!visibles.length && <p className="form-text">No hay cursos para esta carrera y semestre en el período. Créalos desde Cursos.</p>}
      </div>

      <div className="mb-3">
        <label className="form-label" htmlFor="bloqueSala">
          Sala
        </label>
        <select id="bloqueSala" className="form-select" required value={form.aulaId} onChange={(e) => cambiar({ aulaId: e.target.value })}>
          <option value="">Selecciona una sala</option>
          {opcionesSala.map(({ item, motivo }) => (
            <option key={item.id} value={item.id} disabled={Boolean(motivo)}>
              {item.nombre} · capacidad {item.capacidad}
              {motivo && ` — ${motivo}`}
            </option>
          ))}
        </select>
      </div>

      <div className="mb-3">
        <label className="form-label" htmlFor="bloqueTipo">
          Tipo de actividad
        </label>
        <select id="bloqueTipo" className="form-select" value={form.tipo} onChange={(e) => cambiar({ tipo: e.target.value })}>
          {TIPOS.map(([valor, etiqueta]) => (
            <option key={valor} value={valor}>
              {etiqueta}
            </option>
          ))}
        </select>
      </div>

      {bloqueo && !error && (
        <p className="nota nota-error" role="status">
          No disponible en este tramo. {bloqueo}
        </p>
      )}
      {avisos.map((texto) => (
        <p key={texto} className="nota nota-aviso" role="status">
          {texto}
        </p>
      ))}
      {error && (
        <p className="nota nota-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
