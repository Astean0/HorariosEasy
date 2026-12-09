const MENSAJES = {
  "23505": "Ya existe un registro con esos datos.",
  "23503": "No se puede completar la operación porque el registro está relacionado con otros datos.",
  "23514": "Alguno de los valores está fuera del rango permitido.",
  "42501": "Tu usuario no tiene permisos para esta operación. Revisa las políticas RLS de Supabase.",
  "42P01": "La tabla solicitada no está disponible en Supabase.",
  PGRST205: "La tabla solicitada no está disponible en Supabase.",
  PGRST202: "Falta una función en la base de datos. Ejecuta las migraciones de la carpeta supabase/migrations.",
};

/** Traduce un error de Supabase a un texto para la persona; `propios` reemplaza mensajes por código. */
export function explicarError(error, propios = {}) {
  return propios[error?.code] || MENSAJES[error?.code] || error?.message || "No fue posible completar la operación.";
}

/**
 * Con RLS, un UPDATE o DELETE sin permiso no devuelve error: simplemente no afecta filas.
 * Las consultas de escritura piden `.select()` y pasan por aquí para detectarlo.
 */
export function exigirFilas(resultado) {
  if (resultado.error) throw resultado.error;
  if (!resultado.data?.length) {
    throw new Error("La base de datos no aplicó el cambio. Revisa que existan políticas UPDATE y DELETE para esta tabla.");
  }
  return resultado.data;
}
