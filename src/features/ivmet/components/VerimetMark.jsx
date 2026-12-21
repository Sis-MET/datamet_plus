// Marca de VeriMET: el cuadrante de una balanza partido por una V, con el fiel
// al centro. Geometría de IvMET/scripts/brand-assets.cjs (repositorio IvMET),
// en una caja de 600 × 600; los colores salen de --iv-mark-ring y
// --iv-mark-needle, que cambian con el tema.
export default function VerimetMark({ size = 32, title }) {
  return (
    <svg
      className="iv-mark"
      width={size}
      height={size}
      viewBox="0 0 600 600"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path
        d="M58.6 121.88L300 540L541.4 121.88A300 300 0 1 1 58.6 121.88Z"
        fill="var(--iv-mark-ring)"
      />
      <path
        d="M300 416L102.6 74.09A300 300 0 0 1 497.4 74.09Z"
        fill="var(--iv-mark-needle)"
      />
    </svg>
  );
}
