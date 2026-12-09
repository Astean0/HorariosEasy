import { describe, expect, it } from "vitest";
import { TRAMOS, cursosVisibles, minutosPorProfesor, ocupacion, primerCruce, primerCruceDeRecursos, seSolapan } from "./horario.js";

// Escenario del ejemplo completo: Cálculo I en Civil (sem. 1) y Minas (sem. 3).
const malla = [
  { carrera_id: "civil", asignatura_id: "calculo", semestre_carrera: 1 },
  { carrera_id: "minas", asignatura_id: "calculo", semestre_carrera: 3 },
  { carrera_id: "civil", asignatura_id: "dibujo", semestre_carrera: 1 },
];
const cursos = [
  { id: "calc-reg", asignatura_id: "calculo", semestre_id: "regular", profesor_id: "perez", cupos: 40 },
  { id: "dib-reg", asignatura_id: "dibujo", semestre_id: "regular", profesor_id: "soto", cupos: 40 },
  { id: "dib2-reg", asignatura_id: "dibujo", semestre_id: "regular", profesor_id: "perez", cupos: 20 },
  { id: "calc-rep", asignatura_id: "calculo", semestre_id: "repitentes", profesor_id: "perez", cupos: 40 },
  { id: "sin-prof", asignatura_id: "dibujo", semestre_id: "repitentes", profesor_id: null, cupos: 10 },
];
const cursosPorId = new Map(cursos.map((c) => [c.id, c]));
const lunes8 = { dia: "lunes", hora_inicio: "08:00", hora_fin: "09:30" };
const lunes940 = { dia: "lunes", hora_inicio: "09:40", hora_fin: "11:10" };
const bloques = [{ id: "b1", curso_id: "calc-reg", aula_id: "A201", dia: "lunes", hora_inicio: "08:00:00", hora_fin: "09:30:00" }];

describe("tramos", () => {
  it("genera los siete tramos de 08:00 a 19:30", () => {
    expect(TRAMOS.map((t) => `${t.inicio}-${t.fin}`)).toEqual([
      "08:00-09:30", "09:40-11:10", "11:20-12:50", "13:00-14:30", "14:40-16:10", "16:20-17:50", "18:00-19:30",
    ]);
  });
});

describe("solapamiento", () => {
  it("no se pisan si uno termina cuando empieza el otro", () => {
    expect(seSolapan({ dia: "lunes", hora_inicio: "08:00", hora_fin: "09:30" }, { dia: "lunes", hora_inicio: "09:30", hora_fin: "11:00" })).toBe(false);
  });
  it("se pisan si comparten parte del intervalo y el día", () => {
    expect(seSolapan(lunes8, { dia: "lunes", hora_inicio: "09:00", hora_fin: "10:00" })).toBe(true);
    expect(seSolapan(lunes8, { dia: "martes", hora_inicio: "08:00", hora_fin: "09:30" })).toBe(false);
  });
});

describe("visibilidad", () => {
  const ver = (semestreId, carreraId, semestreCarrera) =>
    cursosVisibles({ cursos, malla, semestreId, carreraId, semestreCarrera }).map((c) => c.id);

  it("muestra el curso compartido en Civil 1 y en Minas 3 del mismo período", () => {
    expect(ver("regular", "civil", 1)).toContain("calc-reg");
    expect(ver("regular", "minas", "3")).toEqual(["calc-reg"]);
  });
  it("no mezcla cursos del período regular en repitentes", () => {
    expect(ver("repitentes", "civil", 1)).toEqual(["calc-rep", "sin-prof"]);
  });
  it("al quitar la asignatura de la malla de Civil, desaparece ahí y sigue en Minas", () => {
    const sinCivil = malla.filter((m) => !(m.carrera_id === "civil" && m.asignatura_id === "calculo"));
    const visibles = (carreraId, sem) => cursosVisibles({ cursos, malla: sinCivil, semestreId: "regular", carreraId, semestreCarrera: sem }).map((c) => c.id);
    expect(visibles("civil", 1)).not.toContain("calc-reg");
    expect(visibles("minas", 3)).toEqual(["calc-reg"]);
  });
});

describe("ocupación", () => {
  it("la reserva del regular ocupa sala y profesora también para repitentes", () => {
    const { salas, profesores } = ocupacion({ bloques, cursosPorId, tramo: lunes8 });
    expect(salas.get("A201")?.id).toBe("b1");
    expect(profesores.get("perez")?.id).toBe("b1");
    expect(salas.has("B102")).toBe(false);
    expect(profesores.has("soto")).toBe(false);
  });
  it("en el tramo siguiente vuelven a estar libres", () => {
    const { salas, profesores } = ocupacion({ bloques, cursosPorId, tramo: lunes940 });
    expect(salas.size).toBe(0);
    expect(profesores.size).toBe(0);
  });
  it("al editar un bloque no se cuenta a sí mismo", () => {
    const { salas, profesores } = ocupacion({ bloques, cursosPorId, tramo: lunes8, excluirBloqueId: "b1" });
    expect(salas.size + profesores.size).toBe(0);
  });
  it("un curso sin profesor no marca a nadie como ocupado", () => {
    const sinProfesor = [{ id: "b9", curso_id: "sin-prof", aula_id: "C1", ...lunes8 }];
    expect(ocupacion({ bloques: sinProfesor, cursosPorId, tramo: lunes8 }).profesores.size).toBe(0);
  });
});

describe("carga y cruces", () => {
  it("suma los minutos semanales por profesor", () => {
    const dos = [...bloques, { id: "b2", curso_id: "calc-rep", aula_id: "B102", ...lunes940 }];
    expect(minutosPorProfesor(dos, cursosPorId).get("perez")).toBe(180);
  });
  it("detecta el cruce al asignar un profesor ocupado a un curso ya programado", () => {
    const propios = [{ id: "b3", curso_id: "dib-reg", aula_id: "B102", ...lunes8 }];
    expect(primerCruce(propios, bloques)?.otro.id).toBe("b1");
    expect(primerCruce([{ ...propios[0], ...lunes940 }], bloques)).toBeNull();
  });
  it("al juntar períodos solo cuenta el cruce si comparten sala o profesor", () => {
    const otraSalaOtroProfesor = [{ id: "b4", curso_id: "dib-reg", aula_id: "B102", ...lunes8 }];
    const mismaSala = [{ id: "b5", curso_id: "dib-reg", aula_id: "A201", ...lunes8 }];
    const mismaProfesora = [{ id: "b6", curso_id: "dib2-reg", aula_id: "B102", ...lunes8 }];
    expect(primerCruceDeRecursos(otraSalaOtroProfesor, bloques, cursosPorId)).toBeNull();
    expect(primerCruceDeRecursos(mismaSala, bloques, cursosPorId)?.recurso).toBe("sala");
    expect(primerCruceDeRecursos(mismaProfesora, bloques, cursosPorId)?.recurso).toBe("profesor");
  });
});
