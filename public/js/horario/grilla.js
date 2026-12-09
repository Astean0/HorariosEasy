export function renderizarGrilla({ grid, notice, blocks, courses, subjects, rooms, teachers, teacherMinutes, onCellClick }) {
  const days = [["lunes", "Lunes"], ["martes", "Martes"], ["miercoles", "Miércoles"], ["jueves", "Jueves"], ["viernes", "Viernes"], ["sabado", "Sábado"]];
  grid.innerHTML = `<div class="schedule-corner"></div>${days.map(([, label]) => `<div class="schedule-day">${label}</div>`).join("")}`;
  const hora = minutos => [Math.floor(minutos / 60), minutos % 60].map(n => String(n).padStart(2, "0")).join(":");
  for (let minuto = 480; minuto + 90 <= 1200; minuto += 100) {
    const inicio = hora(minuto), fin = hora(minuto + 90);
    const titulo = document.createElement("div");
    titulo.className = "schedule-hour";
    titulo.textContent = inicio + "–" + fin;
    grid.append(titulo);
    for (const [day, label] of days) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "schedule-cell";
      Object.assign(cell.dataset, {day, start: inicio, end: fin});
      cell.setAttribute("aria-label", label + " " + titulo.textContent);
      grid.append(cell);
    }
  }
  grid.onclick = (event) => {
    const cell = event.target.closest(".schedule-cell");
    if (cell) onCellClick(cell);
  };
  blocks.forEach((block) => {
    const subject = subjects.find((item) => item.id === courses.find((course) => course.id === block.curso_id)?.asignatura_id);
    const course = courses.find((item) => item.id === block.curso_id);
    const teacher = teachers.find((item) => item.id === course?.profesor_id);
    const room = rooms.find((item) => item.id === block.aula_id);
    for (const cell of grid.querySelectorAll(".schedule-cell")) {
      if (cell.dataset.day !== block.dia || cell.dataset.start >= block.hora_fin.slice(0,5) || cell.dataset.end <= block.hora_inicio.slice(0,5)) continue;
      cell.classList.add("schedule-block");
      const detalle = document.createElement("div");
      detalle.textContent = [subject?.nombre, "Curso " + course?.numero_curso, room?.nombre, teacher?.nombre || "Sin profesor"].join(" · ");
      if (course?.cupos > room?.capacidad) detalle.textContent += " · Capacidad insuficiente";
      if (teacher && teacherMinutes?.get(teacher.id) > teacher.horas_maximas_semanales * 60) detalle.textContent += " · Sobrecarga del profesor";
      cell.append(detalle);
    }
  });
  notice.classList.toggle("d-none", Boolean(window.horariosState?.selectedSemester && window.horariosState?.selectedCareer && window.horariosState?.selectedCareerSemester));
}
