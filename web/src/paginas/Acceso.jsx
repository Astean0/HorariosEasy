import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import { useSesion } from "../contexto/Sesion.jsx";
import Aviso, { useAviso } from "../componentes/Aviso.jsx";

const TEXTOS = {
  ingreso: { titulo: "Iniciar sesión", descripcion: "Ingresa para continuar a tu panel.", boton: "Ingresar" },
  registro: { titulo: "Crear cuenta", descripcion: "Registra tu correo institucional para comenzar.", boton: "Crear cuenta" },
  nueva: { titulo: "Nueva contraseña", descripcion: "Escribe la contraseña que usarás desde ahora.", boton: "Guardar contraseña" },
};

/** Inicio de sesión, registro y recuperación de contraseña con Supabase Auth. */
export default function Acceso() {
  const { sesion, recuperando, terminarRecuperacion } = useSesion();
  const navegar = useNavigate();
  const [registro, setRegistro] = useState(false);
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, avisar] = useAviso();

  // Quien llega desde el enlace de recuperación ya tiene sesión, pero debe elegir su contraseña.
  const modo = recuperando ? "nueva" : registro ? "registro" : "ingreso";
  if (sesion && !recuperando) return <Navigate to="/horario" replace />;
  const textos = TEXTOS[modo];
  const destino = `${window.location.origin}/acceso`;

  async function enviar(evento) {
    evento.preventDefault();
    if (!supabase) return avisar("Falta configurar la conexión con Supabase en .env.local.");
    setOcupado(true);
    try {
      if (modo === "nueva") {
        const { error } = await supabase.auth.updateUser({ password: clave });
        if (error) throw error;
        terminarRecuperacion();
        return navegar("/horario", { replace: true });
      }
      const credenciales = { email: correo.trim(), password: clave };
      const resultado =
        modo === "registro"
          ? await supabase.auth.signUp({ ...credenciales, options: { emailRedirectTo: destino } })
          : await supabase.auth.signInWithPassword(credenciales);
      if (resultado.error) throw resultado.error;
      if (modo === "registro" && !resultado.data.session) return avisar("Cuenta creada. Revisa tu correo para confirmar el registro.", "success");
      return navegar("/horario", { replace: true });
    } catch (error) {
      return avisar(error.message === "Invalid login credentials" ? "Correo o contraseña incorrectos." : error.message || "No fue posible completar la operación.");
    } finally {
      setOcupado(false);
    }
  }

  async function recuperar() {
    if (!correo.trim()) return avisar("Escribe tu correo para enviarte el enlace de recuperación.");
    if (!supabase) return avisar("Falta configurar la conexión con Supabase en .env.local.");
    const { error } = await supabase.auth.resetPasswordForEmail(correo.trim(), { redirectTo: destino });
    return error ? avisar(error.message) : avisar("Si el correo existe, recibirás instrucciones para recuperar tu contraseña.", "success");
  }

  return (
    <div className="acceso">
      <Link className="marca marca-clara" to="/">
        <span className="marca-sello">H</span>
        <span>
          Horarios<strong>Easy</strong>
        </span>
      </Link>
      <main className="tarjeta acceso-tarjeta">
        <p className="sobretitulo">Tu espacio académico</p>
        <h1 className="h3 mb-1">{textos.titulo}</h1>
        <p className="text-secondary mb-4">{textos.descripcion}</p>
        <Aviso aviso={aviso} />
        <form onSubmit={enviar}>
          {modo !== "nueva" && (
            <div className="mb-3">
              <label className="form-label" htmlFor="correo">
                Correo institucional
              </label>
              <input id="correo" className="form-control form-control-lg" type="email" autoComplete="email" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
            </div>
          )}
          <div className="mb-4">
            <label className="form-label" htmlFor="clave">
              Contraseña
            </label>
            <input
              id="clave"
              className="form-control form-control-lg"
              type="password"
              minLength={6}
              autoComplete={modo === "ingreso" ? "current-password" : "new-password"}
              required
              value={clave}
              onChange={(e) => setClave(e.target.value)}
            />
            {modo !== "ingreso" && <p className="form-text mb-0">Usa al menos 6 caracteres.</p>}
          </div>
          <button className="btn btn-primary btn-lg w-100" type="submit" disabled={ocupado}>
            {textos.boton}
          </button>
        </form>
        {modo !== "nueva" && (
          <div className="d-flex justify-content-between mt-4 small">
            <button
              type="button"
              className="btn btn-link p-0"
              onClick={() => {
                setRegistro(!registro);
                avisar(null);
              }}
            >
              {registro ? "Ya tengo una cuenta" : "Crear una cuenta"}
            </button>
            {!registro && (
              <button type="button" className="btn btn-link p-0" onClick={recuperar}>
                ¿Olvidaste tu contraseña?
              </button>
            )}
          </div>
        )}
      </main>
      <Link className="small text-secondary" to="/">
        Volver al inicio
      </Link>
    </div>
  );
}
