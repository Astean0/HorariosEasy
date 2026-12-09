import { useEffect } from "react";

/** Ventana emergente con los estilos de Bootstrap, controlada por React. Si recibe onSubmit, es un formulario. */
export default function Modal({ titulo, onCerrar, onSubmit, pie, children }) {
  useEffect(() => {
    const alPulsar = (evento) => {
      if (evento.key === "Escape") onCerrar();
    };
    document.addEventListener("keydown", alPulsar);
    document.body.classList.add("modal-open");
    return () => {
      document.removeEventListener("keydown", alPulsar);
      document.body.classList.remove("modal-open");
    };
  }, [onCerrar]);

  const Contenido = onSubmit ? "form" : "div";
  const propiedades = onSubmit
    ? {
        onSubmit: (evento) => {
          evento.preventDefault();
          onSubmit(evento);
        },
      }
    : {};

  return (
    <>
      <div
        className="modal d-block"
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onMouseDown={(evento) => {
          if (evento.target === evento.currentTarget) onCerrar();
        }}
      >
        <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <Contenido className="modal-content" {...propiedades}>
            <div className="modal-header">
              <h2 className="modal-title h5">{titulo}</h2>
              <button type="button" className="btn-close" aria-label="Cerrar" onClick={onCerrar} />
            </div>
            <div className="modal-body">{children}</div>
            {pie && <div className="modal-footer">{pie}</div>}
          </Contenido>
        </div>
      </div>
      <div className="modal-backdrop show" />
    </>
  );
}
