// Generated cover art: every song gets a distinct "stained glass" tile from its id — no uploads needed.
const PALETTES = [
  ['#F0C24F', '#B4532A', '#3B1D2E'], // candlelight
  ['#7FD1A8', '#1E6B5A', '#0F2A2E'], // pine
  ['#F2A0A0', '#9B3B6B', '#2A1840'], // rose window
  ['#8FC7F0', '#3558A8', '#151B45'], // night sky
  ['#F5D79A', '#C77B30', '#4A2414'], // harvest
  ['#C9B6F2', '#6B4BB8', '#1F1646'], // advent
  ['#F7B267', '#D1495B', '#3C1642'], // dawn
  ['#B8E0A0', '#3F8F5F', '#12332B'], // meadow
];

export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0;
}

export default function Cover({ id, className }: { id: string; className?: string }) {
  const h = hashOf(id);
  const [a, b, c] = PALETTES[h % PALETTES.length];
  const variant = (h >>> 8) % 4;
  const gid = `cv${h.toString(36)}`;
  return (
    <svg className={`cover ${className ?? ''}`} viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${gid}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={b} /><stop offset="1" stopColor={c} /></linearGradient>
        <radialGradient id={`${gid}r`} cx="50%" cy={variant === 1 ? '100%' : '38%'} r="65%"><stop offset="0" stopColor={a} stopOpacity=".95" /><stop offset="1" stopColor={a} stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="200" height="200" fill={`url(#${gid}g)`} />
      <rect width="200" height="200" fill={`url(#${gid}r)`} opacity=".55" />
      {variant === 0 && [0, 1, 2, 3].map(i => ( // cathedral arches
        <path key={i} d={`M${40 + i * 14} 200 V${110 + i * 12} a${60 - i * 14} ${60 - i * 14} 0 0 1 ${120 - i * 28} 0 V200`} fill="none" stroke={a} strokeOpacity={0.75 - i * 0.14} strokeWidth="5" />
      ))}
      {variant === 1 && Array.from({ length: 11 }, (_, i) => { // rays of light
        const ang = Math.PI * (0.08 + (i / 10) * 0.84);
        return <line key={i} x1="100" y1="200" x2={100 - Math.cos(ang) * 260} y2={200 - Math.sin(ang) * 260} stroke={a} strokeOpacity={i % 2 ? 0.28 : 0.55} strokeWidth={i % 2 ? 3 : 7} />;
      })}
      {variant === 2 && [[70, 90, 52], [130, 90, 52], [100, 135, 52]].map(([x, y, r], i) => ( // voices in harmony
        <circle key={i} cx={x} cy={y} r={r} fill={a} fillOpacity=".16" stroke={a} strokeOpacity=".7" strokeWidth="3" />
      ))}
      {variant === 3 && [0, 1, 2, 3, 4].map(i => ( // sound waves
        <path key={i} d={`M-10 ${70 + i * 22} C 40 ${40 + i * 22}, 70 ${110 + i * 22}, 110 ${75 + i * 22} S 180 ${50 + i * 22}, 215 ${85 + i * 22}`} fill="none" stroke={a} strokeOpacity={0.8 - i * 0.13} strokeWidth="4" strokeLinecap="round" />
      ))}
    </svg>
  );
}
