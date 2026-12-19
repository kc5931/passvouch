import { artHash } from "~/lib/art";
const palettes = [
  { variant: "flower", background: "bg-(--app-salmon)", foreground: "text-(--app-carbon)" },
  { variant: "sun", background: "bg-(--app-peacock)", foreground: "text-(--app-cream)" },
  { variant: "star", background: "bg-(--app-royal)", foreground: "text-(--app-cream)" },
  { variant: "orbit", background: "bg-(--app-olive)", foreground: "text-(--app-cream)" },
  { variant: "wave", background: "bg-(--app-purple)", foreground: "text-(--app-cream)" },
] as const;

function curatedIndex(title: string) {
  if (/^(clairo|passvouch demo|demo night)\b/i.test(title)) return 0;
  if (/^mitski\b/i.test(title)) return 1;
  if (/^lorde\b/i.test(title)) return 2;
  return undefined;
}
export function hasTicketArt(title: string) {
  return curatedIndex(title) !== undefined;
}
export function ticketPalette(title: string) {
  const index = curatedIndex(title) ?? artHash(title, "", null) % palettes.length;
  return palettes[index] ?? palettes[0];
}
function petals(count: number, x: number, rx: number, ry: number, fill: string, start = 0) {
  return Array.from({ length: count }, (_, i) => (
    <ellipse
      key={i}
      cx={x}
      cy="50"
      rx={rx}
      ry={ry}
      transform={`rotate(${start + (i * 360) / count} 50 50)`}
      fill={fill}
    />
  ));
}
const prints = {
  flower: (
    <>
      {petals(12, 75, 24.8, 9, "var(--app-brick)", 5)}
      {petals(12, 64, 13, 3, "var(--app-cream)", 5)}
      <circle cx="50" cy="50" r="9" fill="var(--app-brick)" />
    </>
  ),
  sun: (
    <>
      <circle cx="50" cy="50" r="31" fill="var(--app-lemon)" />
      {[53, 59, 65, 71, 77, 83, 89, 95].map((y) => (
        <path
          key={y}
          d={`M0 ${y}q25 -14 50 0t50 0`}
          stroke="var(--app-pistachio)"
          strokeWidth="4"
          fill="none"
        />
      ))}
    </>
  ),
  star: petals(22, 80, 23, 3, "var(--app-sky)"),
  orbit: petals(5, 76, 26, 11, "var(--app-pistachio)", 15),
  wave: petals(8, 73, 22, 9, "var(--app-rose)", 15),
};
export function TicketPrint({
  title,
  variant = ticketPalette(title).variant,
  className,
}: {
  title: string;
  variant?: keyof typeof prints;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      className={className}
    >
      {prints[variant]}
    </svg>
  );
}
