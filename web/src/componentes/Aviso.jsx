import { useCallback, useState } from "react";

/** Mensaje de resultado de una página: const [aviso, avisar] = useAviso(); avisar("texto", "success") */
export function useAviso() {
  const [aviso, setAviso] = useState(null);
  const avisar = useCallback((texto, tipo = "danger") => setAviso(texto ? { texto, tipo } : null), []);
  return [aviso, avisar];
}

export default function Aviso({ aviso, onCerrar }) {
  if (!aviso) return null;
  return (
    <div className={`alert alert-${aviso.tipo} d-flex justify-content-between align-items-start gap-3`} role={aviso.tipo === "danger" ? "alert" : "status"}>
      <span>{aviso.texto}</span>
      {onCerrar && <button type="button" className="btn-close" aria-label="Cerrar aviso" onClick={onCerrar} />}
    </div>
  );
}
