import { createClient } from "@supabase/supabase-js";

const entorno = import.meta.env;
const url = entorno.VITE_SUPABASE_URL || entorno.NEXT_PUBLIC_SUPABASE_URL;
const clave = entorno.VITE_SUPABASE_PUBLISHABLE_KEY || entorno.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Si faltan las variables, la app muestra un aviso en vez de fallar al cargar.
export const supabase = url && clave ? createClient(url, clave) : null;
