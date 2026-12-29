/** Minecraft's sixteen dye colors. */
export const DYES = ['#F9FFFE', '#9D9D97', '#474F52', '#1D1D21', '#835432', '#B02E26', '#F9801D', '#FED83D', '#80C71F', '#5E7C16', '#169C9C', '#3AB3DA', '#3C44AA', '#8932B8', '#C74EBD', '#F38BAA']

/** Color buttons in as many columns as fit; the current color is ringed. */
export default function Swatches({ colors, color, onPick, label }: { colors: string[]; color: string; onPick: (c: string) => void; label: string }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(22px,1fr))] gap-1.5 w-full" role="group" aria-label={label}>
      {colors.map((c) => (
        <button key={c} type="button" title={c} aria-label={c} aria-pressed={c.toLowerCase() === color.toLowerCase()} onClick={() => onPick(c.toLowerCase())}
          className={`aspect-square edged cursor-pointer transition-[outline-color] hover:outline-1 hover:outline-text/40 ${c.toLowerCase() === color.toLowerCase() ? 'outline-2 outline-text outline-offset-1' : ''}`} style={{ background: c }} />
      ))}
    </div>
  )
}
