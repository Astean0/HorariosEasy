// Sustituto de Supabase para `npm run demo`: guarda todo en memoria y se reinicia al recargar.
// Sirve para probar la interfaz sin tocar la base real. Imita solo lo que la app usa:
// consultas simples, restricciones únicas, eliminaciones en cascada o restringidas,
// la función crear_semestre y los triggers de validación de reservas.

let siguiente = 1;
const id = (prefijo) => `${prefijo}-${siguiente++}`;
const U = "uni-prueba";

const tablas = {
  universidades: [{ id: U, nombre: "prueba" }],
  carreras: [
    { id: "civil", universidad_id: U, nombre: "Ingeniería Civil", codigo: "ICV" },
    { id: "minas", universidad_id: U, nombre: "Ingeniería de Minas", codigo: null },
  ],
  asignaturas: [
    { id: "calculo", universidad_id: U, codigo: "MAT101", nombre: "Cálculo I", horas_semanales: 6, creditos: 6 },
    { id: "dibujo", universidad_id: U, codigo: "DIB101", nombre: "Dibujo Técnico", horas_semanales: 4, creditos: null },
  ],
  profesores: [
    { id: "perez", universidad_id: U, nombre: "Ana Pérez", correo: null, horas_maximas_semanales: 2 },
    { id: "soto", universidad_id: U, nombre: "Luis Soto", correo: "lsoto@example.com", horas_maximas_semanales: 20 },
  ],
  aulas: [
    { id: "a201", universidad_id: U, nombre: "A201", capacidad: 45, equipamiento: ["proyector"] },
    { id: "b102", universidad_id: U, nombre: "B102", capacidad: 30, equipamiento: [] },
  ],
  malla_curricular: [
    { carrera_id: "civil", asignatura_id: "calculo", universidad_id: U, semestre_carrera: 1, tipo: "obligatoria" },
    { carrera_id: "minas", asignatura_id: "calculo", universidad_id: U, semestre_carrera: 3, tipo: "obligatoria" },
    { carrera_id: "civil", asignatura_id: "dibujo", universidad_id: U, semestre_carrera: 1, tipo: "obligatoria" },
  ],
  semestres: [{ id: "regular", universidad_id: U, anio: 2026, numero: 1, nombre: "2026-1", fecha_inicio: null, fecha_fin: null }],
  cursos: [
    { id: "calc-1", universidad_id: U, asignatura_id: "calculo", semestre_id: "regular", profesor_id: "perez", numero_curso: "1", cupos: 40 },
    { id: "dib-1", universidad_id: U, asignatura_id: "dibujo", semestre_id: "regular", profesor_id: "soto", numero_curso: "1", cupos: 40 },
    { id: "dib-2", universidad_id: U, asignatura_id: "dibujo", semestre_id: "regular", profesor_id: "perez", numero_curso: "2", cupos: 25 },
  ],
  bloques_horario: [],
};

const UNICOS = {
  carreras: ["universidad_id", "nombre"],
  aulas: ["universidad_id", "nombre"],
  asignaturas: ["universidad_id", "codigo"],
  semestres: ["universidad_id", "nombre"],
  cursos: ["asignatura_id", "semestre_id", "numero_curso"],
  malla_curricular: ["carrera_id", "asignatura_id"],
};
// tabla hija, columna, tabla padre, comportamiento al eliminar el padre
const REFERENCIAS = [
  ["malla_curricular", "carrera_id", "carreras", "cascada"],
  ["malla_curricular", "asignatura_id", "asignaturas", "cascada"],
  ["cursos", "asignatura_id", "asignaturas", "cascada"],
  ["cursos", "semestre_id", "semestres", "cascada"],
  ["cursos", "profesor_id", "profesores", "restringir"],
  ["bloques_horario", "curso_id", "cursos", "cascada"],
  ["bloques_horario", "aula_id", "aulas", "restringir"],
];

const fallo = (code, message) => Object.assign(new Error(message), { code });
const mismaFila = (a, b) => (a.id ? a.id === b.id : a.carrera_id === b.carrera_id && a.asignatura_id === b.asignatura_id);

function revisarUnico(tabla, fila) {
  const columnas = UNICOS[tabla];
  if (columnas && tablas[tabla].some((otra) => !mismaFila(otra, fila) && columnas.every((c) => otra[c] === fila[c]))) {
    throw fallo("23505", "duplicate key value violates unique constraint");
  }
}

const periodoDe = (curso) => tablas.semestres.find((s) => s.id === curso.semestre_id);
const cursoDe = (bloque) => tablas.cursos.find((c) => c.id === bloque.curso_id);
const mismoPeriodo = (a, b) => a.universidad_id === b.universidad_id && a.anio === b.anio && a.numero === b.numero;
const sePisan = (a, b) => a.dia === b.dia && a.hora_inicio < b.hora_fin && b.hora_inicio < a.hora_fin;

/** Trigger validar_reserva_bloque. */
function validarReserva(bloque) {
  const curso = cursoDe(bloque);
  const choca = tablas.bloques_horario.some((otro) => {
    const otroCurso = cursoDe(otro);
    return (
      otro.id !== bloque.id &&
      mismoPeriodo(periodoDe(otroCurso), periodoDe(curso)) &&
      sePisan(otro, bloque) &&
      (otro.aula_id === bloque.aula_id || (curso.profesor_id && otroCurso.profesor_id === curso.profesor_id))
    );
  });
  if (choca) throw fallo("P0001", "La sala o el profesor ya tiene una reserva en ese tramo.");
}

function eliminarFila(tabla, fila) {
  for (const [hija, columna, padre, modo] of REFERENCIAS) {
    if (padre !== tabla) continue;
    const dependientes = tablas[hija].filter((f) => f[columna] === fila.id);
    if (dependientes.length && modo === "restringir") throw fallo("23503", "violates foreign key constraint");
    dependientes.forEach((dependiente) => eliminarFila(hija, dependiente));
  }
  tablas[tabla] = tablas[tabla].filter((f) => f !== fila);
}

class Consulta {
  constructor(tabla) {
    this.tabla = tabla;
    this.accion = "select";
    this.filtros = [];
    this.orden = [];
  }
  select(_columnas, opciones) {
    if (this.accion === "select") this.opciones = opciones;
    return this;
  }
  insert(datos) {
    return Object.assign(this, { accion: "insert", datos });
  }
  update(datos) {
    return Object.assign(this, { accion: "update", datos });
  }
  delete() {
    return Object.assign(this, { accion: "delete" });
  }
  eq(columna, valor) {
    this.filtros.push((fila) => fila[columna] === valor);
    return this;
  }
  in(columna, valores) {
    this.filtros.push((fila) => valores.includes(fila[columna]));
    return this;
  }
  order(columna, { ascending = true } = {}) {
    this.orden.push([columna, ascending ? 1 : -1]);
    return this;
  }
  ejecutar() {
    const coinciden = () => tablas[this.tabla].filter((fila) => this.filtros.every((filtro) => filtro(fila)));
    if (this.accion === "insert") {
      const fila = { ...this.datos };
      if (this.tabla !== "malla_curricular") fila.id = id(this.tabla);
      revisarUnico(this.tabla, fila);
      if (this.tabla === "bloques_horario") validarReserva(fila);
      tablas[this.tabla].push(fila);
      return { data: [fila] };
    }
    if (this.accion === "update") {
      const filas = coinciden();
      for (const fila of filas) {
        const nueva = { ...fila, ...this.datos };
        revisarUnico(this.tabla, nueva);
        if (this.tabla === "bloques_horario") validarReserva(nueva);
        Object.assign(fila, this.datos);
      }
      return { data: filas };
    }
    if (this.accion === "delete") {
      const filas = coinciden();
      filas.forEach((fila) => eliminarFila(this.tabla, fila));
      return { data: filas };
    }
    const filas = coinciden().sort((a, b) => {
      for (const [columna, sentido] of this.orden) {
        const comparacion = typeof a[columna] === "number" ? a[columna] - b[columna] : String(a[columna]).localeCompare(String(b[columna]), "es");
        if (comparacion) return comparacion * sentido;
      }
      return 0;
    });
    return this.opciones?.head ? { data: null, count: filas.length } : { data: filas.map((fila) => ({ ...fila })) };
  }
  then(resolver, rechazar) {
    let resultado;
    try {
      resultado = { error: null, ...this.ejecutar() };
    } catch (error) {
      resultado = { data: null, error };
    }
    return Promise.resolve(resultado).then(resolver, rechazar);
  }
}

let sesion = { user: { id: "demo", email: "demo@example.com" } };
const oyentes = new Set();
const avisar = (evento) => oyentes.forEach((oyente) => oyente(evento, sesion));

export const supabase = {
  from: (tabla) => new Consulta(tabla),
  async rpc(nombre, { datos, universidad, origen }) {
    if (nombre !== "crear_semestre") return { data: null, error: fallo("PGRST202", "function not found") };
    try {
      const semestre = { id: id("semestres"), universidad_id: universidad, ...datos };
      revisarUnico("semestres", semestre);
      tablas.semestres.push(semestre);
      for (const curso of tablas.cursos.filter((c) => c.semestre_id === origen)) {
        tablas.cursos.push({ ...curso, id: id("cursos"), semestre_id: semestre.id });
      }
      return { data: semestre.id, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  auth: {
    getSession: async () => ({ data: { session: sesion } }),
    onAuthStateChange(oyente) {
      oyentes.add(oyente);
      return { data: { subscription: { unsubscribe: () => oyentes.delete(oyente) } } };
    },
    async signOut() {
      sesion = null;
      avisar("SIGNED_OUT");
      return { error: null };
    },
    async signInWithPassword({ email }) {
      sesion = { user: { id: "demo", email } };
      avisar("SIGNED_IN");
      return { data: { session: sesion }, error: null };
    },
    signUp: async () => ({ data: { session: null }, error: null }),
    resetPasswordForEmail: async () => ({ error: null }),
    updateUser: async () => ({ error: null }),
  },
};
