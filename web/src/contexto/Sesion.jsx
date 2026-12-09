import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { explicarError } from "../lib/errores.js";

const CLAVE_UNIVERSIDAD = "horariosEasy.universityId";
const Contexto = createContext(null);

export const useSesion = () => useContext(Contexto);

/** Sesión de Supabase Auth y universidad de trabajo, disponibles en toda la app. */
export function ProveedorSesion({ children }) {
  // undefined = todavía no se sabe; null = sin sesión
  const [sesion, setSesion] = useState(supabase ? undefined : null);
  const [recuperando, setRecuperando] = useState(false);
  const [universidades, setUniversidades] = useState(null);
  const [universidadId, setUniversidadId] = useState(() => sessionStorage.getItem(CLAVE_UNIVERSIDAD) || "");
  const [errorUniversidades, setErrorUniversidades] = useState("");

  useEffect(() => {
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => setSesion(data.session));
    const { data } = supabase.auth.onAuthStateChange((evento, nueva) => {
      setSesion(nueva);
      if (evento === "PASSWORD_RECOVERY") setRecuperando(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const elegirUniversidad = useCallback((id) => {
    setUniversidadId(id);
    if (id) sessionStorage.setItem(CLAVE_UNIVERSIDAD, id);
    else sessionStorage.removeItem(CLAVE_UNIVERSIDAD);
  }, []);

  const usuarioId = sesion?.user?.id;
  useEffect(() => {
    if (!usuarioId) return undefined;
    let vigente = true;
    supabase
      .from("universidades")
      .select("id,nombre")
      .order("nombre")
      .then(({ data, error }) => {
        if (!vigente) return;
        if (error) {
          setErrorUniversidades(explicarError(error));
          setUniversidades([]);
          return;
        }
        const lista = data || [];
        setUniversidades(lista);
        setErrorUniversidades(
          lista.length ? "" : "No hay universidades visibles para tu usuario. Revisa que la tabla tenga registros y una política SELECT.",
        );
        const guardada = sessionStorage.getItem(CLAVE_UNIVERSIDAD);
        if (lista.length === 1) elegirUniversidad(lista[0].id);
        else if (!lista.some((u) => u.id === guardada)) elegirUniversidad("");
      });
    return () => {
      vigente = false;
    };
  }, [usuarioId, elegirUniversidad]);

  const cerrarSesion = useCallback(async () => {
    await supabase?.auth.signOut();
    elegirUniversidad("");
    setUniversidades(null);
  }, [elegirUniversidad]);

  const valor = useMemo(
    () => ({
      sesion,
      recuperando,
      terminarRecuperacion: () => setRecuperando(false),
      universidades,
      universidadId,
      elegirUniversidad,
      errorUniversidades,
      cerrarSesion,
    }),
    [sesion, recuperando, universidades, universidadId, elegirUniversidad, errorUniversidades, cerrarSesion],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
