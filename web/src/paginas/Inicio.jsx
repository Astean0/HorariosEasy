import { Link } from "react-router-dom";
import { useSesion } from "../contexto/Sesion.jsx";

const PASOS = [
  ["01", "Registra los datos", "Carreras, asignaturas, profesores y salas, una sola vez."],
  ["02", "Abre los cursos del período", "Cada curso tiene su profesor y sus cupos, y aparece en todas las carreras de su asignatura."],
  ["03", "Programa con un clic", "Elige un tramo y el sistema te muestra qué salas y profesores están libres antes de guardar."],
];
const MUESTRA = ["a", "", "b", "", "a", "", "", "c", "", "a", "", "b", "a", "", "", "b", "", "c"];

/** Portada pública. */
export default function Inicio() {
  const { sesion } = useSesion();
  const destino = sesion ? "/horario" : "/acceso";
  return (
    <div className="portada">
      <header className="portada-barra">
        <span className="marca marca-clara">
          <span className="marca-sello">H</span>
          <span>
            Horarios<strong>Easy</strong>
          </span>
        </span>
        <Link className="btn btn-primary" to={destino}>
          {sesion ? "Ir al horario" : "Ingresar"}
        </Link>
      </header>

      <main>
        <section className="portada-heroe">
          <div>
            <p className="sobretitulo">Horarios universitarios</p>
            <h1>Arma el horario sabiendo qué está libre.</h1>
            <p className="portada-bajada">
              Una herramienta para coordinar cursos, salas y profesores de cada semestre. Las salas ocupadas y los profesores con clase se ven antes de
              guardar, no después.
            </p>
            <Link className="btn btn-primary btn-lg" to={destino}>
              Comenzar
            </Link>
          </div>
          <div className="portada-muestra" aria-hidden="true">
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map((dia) => (
              <span key={dia} className="portada-dia">
                {dia}
              </span>
            ))}
            {MUESTRA.map((tono, indice) => (
              <span key={indice} className={tono ? `portada-celda portada-celda-${tono}` : "portada-celda"} />
            ))}
          </div>
        </section>

        <section className="portada-pasos">
          {PASOS.map(([numero, titulo, texto]) => (
            <article key={numero} className="tarjeta">
              <span className="portada-numero">{numero}</span>
              <h2 className="h5">{titulo}</h2>
              <p className="text-secondary mb-0">{texto}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="portada-pie">HorariosEasy · Organización académica</footer>
    </div>
  );
}
