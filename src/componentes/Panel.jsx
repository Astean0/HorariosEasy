import { Link, NavLink, Navigate, Outlet } from "react-router-dom";
import { useSesion } from "../contexto/Sesion.jsx";

const SECCIONES = [
  ["/horario", "Horario"],
  ["/semestres", "Semestres"],
  ["/carreras", "Carreras"],
  ["/asignaturas", "Asignaturas"],
  ["/profesores", "Profesores"],
  ["/salas", "Salas"],
  ["/cursos", "Cursos"],
];

/** Marco de las pantallas de gestión: exige sesión, muestra la navegación y la universidad de trabajo. */
export default function Panel() {
  const { sesion, universidades, universidadId, elegirUniversidad, errorUniversidades, cerrarSesion } = useSesion();

  if (sesion === undefined) return <p className="cargando">Cargando…</p>;
  if (!sesion) return <Navigate to="/acceso" replace />;

  const selector = (
    <select
      id="universidad"
      className="form-select form-select-sm"
      value={universidadId}
      onChange={(evento) => elegirUniversidad(evento.target.value)}
    >
      <option value="">Selecciona una universidad</option>
      {(universidades || []).map((u) => (
        <option key={u.id} value={u.id}>
          {u.nombre}
        </option>
      ))}
    </select>
  );

  return (
    <div className="panel">
      <aside className="lateral">
        <Link className="marca" to="/horario">
          <span className="marca-sello">H</span>
          <span>
            Horarios<strong>Easy</strong>
          </span>
        </Link>
        <nav className="lateral-nav" aria-label="Secciones">
          {SECCIONES.map(([ruta, nombre]) => (
            <NavLink key={ruta} to={ruta} className="lateral-enlace">
              {nombre}
            </NavLink>
          ))}
        </nav>
        <div className="lateral-pie">
          <label className="lateral-etiqueta" htmlFor="universidad">
            Universidad
          </label>
          {selector}
          <p className="lateral-usuario" title={sesion.user.email}>
            {sesion.user.email}
          </p>
          <button type="button" className="btn btn-sm btn-outline-light w-100" onClick={cerrarSesion}>
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="contenido">
        {universidades === null ? (
          <p className="cargando">Cargando universidades…</p>
        ) : universidadId ? (
          // La clave reinicia el estado de la página al cambiar de universidad.
          <Outlet key={universidadId} />
        ) : (
          <section className="tarjeta vacio">
            <h1 className="h4">Selecciona una universidad</h1>
            {errorUniversidades ? (
              <p className="text-danger mb-0">{errorUniversidades}</p>
            ) : (
              <p className="text-secondary mb-0">Elige en el menú de la izquierda la universidad cuyos datos quieres organizar.</p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
