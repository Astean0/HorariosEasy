import { crearCliente, obtenerUniversidadSeleccionada, guardarUniversidadSeleccionada, limpiarUniversidadSeleccionada } from "../nucleo/supabase-cliente.js";
import { renderizarGrilla } from "./grilla.js";


const supabaseClient = crearCliente();
const state = {
  universityId: obtenerUniversidadSeleccionada(),
  semesters: [],
  careers: [],
  subjects: [],
  teachers: [],
  rooms: [],
  curriculum: [],
  blocks: [],
  courses: [],
  periodCourses: [],
  occupied: [],
  selectedSemester: "",
  selectedCareer: "",
  selectedCareerSemester: "",
};
const byId = (id) => document.querySelector(`#${id}`);
const showAlert = (message, type = "danger") => { const alert = byId("appAlert"); alert.textContent = message; alert.className = `alert alert-${type}`; };
const tableQuery = (table) => supabaseClient.from(table).select("*").eq("universidad_id", state.universityId);

function explainError(error) {
  if (error?.code === "23505") return "Ya existe un registro con esos datos.";
  if (error?.code === "23503") return "No se puede completar la operación porque el registro está relacionado con otros datos.";
  if (error?.code === "42501") return "Tu usuario no tiene permisos para consultar estos datos. Revisa las políticas RLS de Supabase.";
  if (error?.code === "PGRST205" || error?.code === "42P01") return "La tabla solicitada no está disponible en el esquema público de Supabase.";
  return error?.message || "No fue posible completar la operación.";
}

function renderSemesters() {
  byId("semesterSelect").innerHTML = `<option value="">Selecciona un semestre</option>${state.semesters.map((item) => `<option value="${item.id}">${item.anio}-${item.numero} · ${item.nombre}</option>`).join("")}`;
}

function renderSchedule() {
  window.horariosState = state;
  renderizarGrilla({
    grid: byId("scheduleGrid"),
    notice: byId("editorNotice"),
    blocks: state.blocks,
    courses: state.courses,
    subjects: state.subjects,
    rooms: state.rooms,
    teachers: state.teachers,
    teacherMinutes: state.teacherMinutes,
    onCellClick: abrirTramo,
  });
}

function renderCareerSemesters() {
  byId("careerSemesterSelect").innerHTML = `<option value="">Semestre</option>${[...new Set(state.curriculum.filter((item) => item.carrera_id === state.selectedCareer).map((item) => item.semestre_carrera))].map((semester) => `<option value="${semester}">Semestre ${semester}</option>`).join("")}`;
}

const filterIds = ["semesterSelect", "careerSelect", "careerSemesterSelect"];
const filterKey = id => ["horariosEasy", state.universityId, id].join(".");
function restoredValue(id) {
  const select = byId(id);
  select.value = sessionStorage.getItem(filterKey(id)) || "";
  if (select.selectedIndex < 0) select.value = "";
  return select.value;
}

async function loadData() {
  const university = state.universityId;
  const queries = await Promise.all([
    tableQuery("semestres").order("anio", { ascending: false }).order("numero"),
    tableQuery("carreras").order("nombre"),
    tableQuery("asignaturas").order("codigo"),
    tableQuery("profesores").order("nombre"),
    tableQuery("aulas").order("nombre"),
    supabaseClient.from("malla_curricular").select("*").eq("universidad_id", state.universityId),
  ]);
  if (university !== state.universityId) return;
  const failed = queries.find((result) => result.error);
  if (failed) throw failed.error;
  [state.semesters, state.careers, state.subjects, state.teachers, state.rooms, state.curriculum] = queries.map((result) => result.data || []);
  renderSemesters();
  byId("careerSelect").innerHTML = `<option value="">Carrera</option>${state.careers.map((item) => `<option value="${item.id}">${item.nombre}</option>`).join("")}`;
  state.selectedSemester = restoredValue("semesterSelect");
  state.selectedCareer = restoredValue("careerSelect");
  renderCareerSemesters();
  state.selectedCareerSemester = restoredValue("careerSemesterSelect");
  await loadBlocks();
}

let revision = 0;
async function loadBlocks() {
  const version = ++revision;
  state.blocks = []; state.courses = []; state.occupied = [];
  renderSchedule();
  const semester = state.semesters.find(s => s.id === state.selectedSemester);
  if (!semester || !state.selectedCareerSemester) return;
  const period = state.semesters.filter(s => s.anio === semester.anio && s.numero === semester.numero);
  const result = await tableQuery("cursos").in("semestre_id", period.map(s => s.id));
  if (result.error) throw result.error;
  const courses = result.data;
  const occupied = [];
  for (let offset = 0; offset < courses.length; offset += 80) {
    const batch = courses.slice(offset, offset + 80).map(c => c.id);
    const blocks = await supabaseClient.from("bloques_horario").select("*").in("curso_id", batch);
    if (blocks.error) throw blocks.error;
    occupied.push(...blocks.data);
  }
  if (version !== revision) return;
  const subjects = new Set(state.curriculum.filter(m => m.carrera_id === state.selectedCareer && String(m.semestre_carrera) === state.selectedCareerSemester).map(m => m.asignatura_id));
  state.periodCourses = courses;
  state.occupied = occupied;
  state.courses = courses.filter(c => c.semestre_id === semester.id && subjects.has(c.asignatura_id));
  const visible = new Set(state.courses.map(c => c.id));
  const minutes = time => Number(time.slice(0,2)) * 60 + Number(time.slice(3,5));
  const assigned = new Map();
  const courseById = new Map(courses.map(c => [c.id,c]));
  for (const b of occupied) {
    const teacher = courseById.get(b.curso_id).profesor_id;
    assigned.set(teacher, (assigned.get(teacher) || 0) + minutes(b.hora_fin) - minutes(b.hora_inicio));
  }
  state.teacherMinutes = assigned;
  state.blocks = occupied.filter(b => visible.has(b.curso_id));
  renderSchedule();
}
function nombre(lista, id) {
  return lista.find(x => x.id === id)?.nombre || "";
}
function abrirTramo(cell) {
  if (!state.selectedCareerSemester || !state.selectedSemester) return;
  const {day, start, end} = cell.dataset;
  byId("blockForm").reset();
  byId("blockDay").value = day;
  byId("blockStart").value = start;
  byId("blockEnd").value = end;
  byId("blockModalTitle").textContent = "Nuevo bloque · " + day + " " + start + "–" + end;
  const rooms = new Map(), teachers = new Map();
  for (const b of state.occupied) {
    if (day !== b.dia || start >= b.hora_fin.slice(0,5) || end <= b.hora_inicio.slice(0,5)) continue;
    const c = state.periodCourses.find(c => c.id === b.curso_id);
    const careers = state.curriculum.filter(m => m.asignatura_id === c.asignatura_id).map(m => nombre(state.careers, m.carrera_id) + " semestre " + m.semestre_carrera);
    const detail = [nombre(state.subjects, c.asignatura_id), "Curso " + c.numero_curso, ...careers, nombre(state.semesters, c.semestre_id), nombre(state.rooms, b.aula_id), b.hora_inicio.slice(0,5) + "–" + b.hora_fin.slice(0,5)].join(" · ");
    rooms.set(b.aula_id, detail);
    teachers.set(c.profesor_id, detail);
  }
  function opciones(id, titulo, registros, etiqueta, motivo) {
    const options = registros.map(r => {
      const razon = motivo(r);
      const option = new Option(etiqueta(r) + (razon ? " — " + razon : ""), r.id);
      option.disabled = Boolean(razon);
      return option;
    });
    byId(id).replaceChildren(new Option(titulo, ""), ...options.sort((a,b) => a.disabled - b.disabled));
  }
  opciones("blockCourse", "Selecciona un curso", state.courses,
    c => [nombre(state.subjects,c.asignatura_id), "Curso " + c.numero_curso, nombre(state.teachers,c.profesor_id)].join(" · "),
    c => c.profesor_id ? teachers.get(c.profesor_id) : "Falta asignar profesor");
  opciones("blockRoom", "Selecciona una sala", state.rooms, r => r.nombre + " · capacidad " + r.capacidad, r => rooms.get(r.id));
  byId("blockMessage").textContent = state.courses.length ? "" : "Crea un curso para esta malla y semestre desde Cursos.";
  bootstrap.Modal.getOrCreateInstance(byId("blockModal")).show();
}

async function loadUniversities() {
  const { data, error } = await supabaseClient.from("universidades").select("id,nombre").order("nombre");
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      throw new Error("La tabla universidades no está disponible en el esquema público de Supabase.");
    }
    if (error.code === "42501") {
      throw new Error("Tu usuario no tiene permiso para leer universidades. Activa una política SELECT para usuarios autenticados.");
    }
    throw error;
  }
  const select = byId("universitySelect");
  const initial = byId("universityInitialSelect");
  const options = `<option value="">Selecciona una universidad</option>${(data || []).map((item) => `<option value="${item.id}">${item.nombre}</option>`).join("")}`;
  select.innerHTML = options;
  initial.innerHTML = options;
  if (!data?.length) throw new Error("Supabase respondió correctamente, pero no hay universidades visibles para este usuario. Revisa que la tabla tenga registros y una política SELECT para usuarios autenticados.");
  if (data.length === 1) { await selectUniversity(data[0].id); return; }
  if (state.universityId && data.some((item) => item.id === state.universityId)) {
    selectUniversity(state.universityId);
  } else {
    bootstrap.Modal.getOrCreateInstance(byId("universityModal")).show();
  }
}

async function selectUniversity(id) {
  ++revision;
  Object.assign(state, {selectedSemester:"", selectedCareer:"", selectedCareerSemester:"", courses:[], blocks:[], occupied:[]});
  byId("careerSemesterSelect").replaceChildren(new Option("Semestre", ""));
  state.universityId = id;
  guardarUniversidadSeleccionada(id);
  byId("universitySelect").value = id;
  bootstrap.Modal.getInstance(byId("universityModal"))?.hide();
  try { await loadData(); } catch (error) { showAlert(explainError(error)); }
}


for (const id of filterIds) {
  byId(id).addEventListener("change", async () => {
    state.selectedSemester = byId("semesterSelect").value;
    state.selectedCareer = byId("careerSelect").value;
    if (id === "careerSelect") renderCareerSemesters();
    state.selectedCareerSemester = byId("careerSemesterSelect").value;
    for (const filter of filterIds) sessionStorage.setItem(filterKey(filter), byId(filter).value);
    try { await loadBlocks(); } catch (error) { showAlert(explainError(error)); }
  });
}

function avisarCapacidad() {
  const curso = state.courses.find(c => c.id === byId("blockCourse").value);
  const sala = state.rooms.find(r => r.id === byId("blockRoom").value);
  byId("blockMessage").textContent = curso && sala && curso.cupos > sala.capacidad
    ? "El curso tiene " + curso.cupos + " cupos y la sala tiene capacidad para " + sala.capacidad + ". Puedes guardar igualmente." : "";
}
byId("blockRoom").onchange = avisarCapacidad;
byId("blockCourse").onchange = avisarCapacidad;
byId("blockForm").addEventListener("submit", async event => {
  event.preventDefault();
  const boton = event.submitter;
  boton.disabled = true;
  try {
    const {error} = await supabaseClient.from("bloques_horario").insert({
      curso_id: byId("blockCourse").value, aula_id: byId("blockRoom").value,
      dia: byId("blockDay").value, hora_inicio: byId("blockStart").value,
      hora_fin: byId("blockEnd").value, tipo: byId("blockType").value
    });
    if (error) throw error;
    bootstrap.Modal.getInstance(byId("blockModal")).hide();
    showAlert("Bloque guardado correctamente.", "success");
    await loadBlocks();
  } catch (error) {
    byId("blockMessage").textContent = explainError(error);
    showAlert(explainError(error));
    await loadBlocks();
  } finally { boton.disabled = false; }
});
byId("universityInitialSelect").addEventListener("change", (event) => { byId("useUniversity").disabled = !event.target.value; });
byId("useUniversity").addEventListener("click", () => selectUniversity(byId("universityInitialSelect").value));
byId("universitySelect").addEventListener("change", (event) => { if (event.target.value) selectUniversity(event.target.value); });
byId("signOut").addEventListener("click", async () => { await supabaseClient?.auth.signOut(); limpiarUniversidadSeleccionada(); window.location.assign("/"); });

(async () => {
  try {
    if (!supabaseClient) throw new Error("Falta configurar la conexión con Supabase.");
    const session = await supabaseClient.auth.getSession();
    if (!session.data.session) { window.location.assign("/auth.html"); return; }
    await loadUniversities();
  } catch (error) { showAlert(explainError(error)); }
})();
