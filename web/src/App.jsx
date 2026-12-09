import { Navigate, Route, Routes } from "react-router-dom";
import Panel from "./componentes/Panel.jsx";
import Inicio from "./paginas/Inicio.jsx";
import Acceso from "./paginas/Acceso.jsx";
import Horario from "./paginas/Horario.jsx";
import Semestres from "./paginas/Semestres.jsx";
import Catalogo from "./paginas/Catalogo.jsx";
import Asignaturas from "./paginas/Asignaturas.jsx";
import Cursos from "./paginas/Cursos.jsx";

// Direcciones de la versión anterior, para que los enlaces guardados sigan funcionando.
const ANTIGUAS = {
  "/app.html": "/horario",
  "/auth.html": "/acceso",
  "/malla.html": "/asignaturas",
  "/semestres.html": "/semestres",
  "/carreras.html": "/carreras",
  "/asignaturas.html": "/asignaturas",
  "/profesores.html": "/profesores",
  "/salas.html": "/salas",
  "/cursos.html": "/cursos",
};

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="/acceso" element={<Acceso />} />
      <Route element={<Panel />}>
        <Route path="/horario" element={<Horario />} />
        <Route path="/semestres" element={<Semestres />} />
        <Route path="/carreras" element={<Catalogo key="carreras" tipo="carreras" />} />
        <Route path="/asignaturas" element={<Asignaturas />} />
        <Route path="/profesores" element={<Catalogo key="profesores" tipo="profesores" />} />
        <Route path="/salas" element={<Catalogo key="salas" tipo="salas" />} />
        <Route path="/cursos" element={<Cursos />} />
      </Route>
      {Object.entries(ANTIGUAS).map(([antigua, nueva]) => (
        <Route key={antigua} path={antigua} element={<Navigate to={nueva} replace />} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
