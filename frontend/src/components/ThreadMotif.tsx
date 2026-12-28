// Static stitch lines echo the viewer's eight-point example.
export function ThreadMotif() {
  return (
    <svg
      aria-hidden="true"
      className="motif"
      viewBox="0 0 320 232"
      fill="none"
      stroke="currentColor"
    >
      <g transform="translate(162 116)">
        {Array.from({ length: 8 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 45})`}>
            <path d="M-29 -70L0 -109 29 -70 M-25 -60L0 -94 25 -60 M-16 -38L0 -66 16 -38 M-10 -24L0 -42 10 -24" />
            <path
              strokeDasharray="3 2"
              d="M-28 -66L0 -102 28 -66 M-20 -49L0 -80 20 -49 M-13 -31L0 -54 13 -31"
            />
            <path
              opacity=".55"
              d="M-26 -61L0 -84 26 -61 M-25 -58L0 -79 25 -58 M-23 -55L0 -74 23 -55 M-22 -52L0 -69 22 -52 M-19 -48L0 -64 19 -48"
            />
            <path d="M0 -113V-152 M0 -35V-23" strokeDasharray="2 4" />
          </g>
        ))}
      </g>
    </svg>
  );
}
