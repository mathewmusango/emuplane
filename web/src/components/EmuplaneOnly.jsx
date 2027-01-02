// Marks a control Emuplane adds on top of AWS: the console says so where the action sits.

const NOTE =
  'Emuplane adds this: AWS does not offer it on this page, and Emuplane runs it in its own control.'

export default function EmuplaneOnly({ note = NOTE }) {
  return (
    <sup className="emu-sup" title={note} aria-label="Emuplane added">
      EM
    </sup>
  )
}
