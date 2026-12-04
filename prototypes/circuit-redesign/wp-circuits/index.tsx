import { Ellipsis, Pin, Plus, Search, TriangleAlert, Undo2 } from 'lucide-react'
import { Row, Stage } from '../../kit'
import { AppWindow, Sym, type Kind } from '../wp-shared/parts'
import './circuits.css'

// Redesign concept: the Circuits tab. A still.
// What changed from round 7 (prototype/circuit-list-shadcn):
// - three columns by what a Circuit feeds (Lights, Sockets, Appliances), not
//   eight equal cards: the four one-device circuits shrink to rows in one card;
// - devices grouped by room inside a card, so you can tell which light is where;
// - the three links under every card are gone: the card opens the editor,
//   the rest is in its ⋯ menu;
// - a Warning says what is wrong, on the card it belongs to, with its fix;
// - pins are counted once in the header, next to Back to suggestions.

type RoomRow = { room: string; devices: (Kind | { k: Kind; warn?: boolean; pin?: boolean })[] }

function Dev({ d }: { d: RoomRow['devices'][number] }) {
  const o = typeof d === 'string' ? { k: d } : d
  return (
    <span className="wpc-dev" data-warn={'warn' in o && o.warn ? '' : undefined} data-pin={'pin' in o && o.pin ? '' : undefined}>
      <Sym kind={o.k} />
      {'pin' in o && o.pin && <span className="wpc-pin"><Pin size={9} strokeWidth={2.5} /></span>}
    </span>
  )
}

function Rooms({ rows }: { rows: RoomRow[] }) {
  return (
    <div className="wpc-rooms">
      {rows.map((r) => (
        <div className="wpc-room" key={r.room}>
          <span className="wpc-room__name">{r.room}</span>
          <span className="wpc-room__devs">{r.devices.map((d, i) => <Dev key={i} d={d} />)}</span>
        </div>
      ))}
    </div>
  )
}

function Card({ code, name, meta, rows, warn, open }: { code: string; name: string; meta: string; rows: RoomRow[]; warn?: { text: string; fix: string }; open?: boolean }) {
  return (
    <section className="wpc-card" data-open={open || undefined}>
      <header className="wpc-card__head">
        <span className="wp-code">{code}</span>
        <span className="wpc-card__name">{name}</span>
        <span className="wpc-more"><Ellipsis size={16} strokeWidth={1.75} /></span>
      </header>
      <div className="wpc-card__meta">{meta}</div>
      <Rooms rows={rows} />
      {warn && (
        <footer className="wpc-card__warn">
          <span className="wp-warnline"><TriangleAlert size={14} strokeWidth={2} />{warn.text}</span>
          <span className="wpc-fix">{warn.fix}</span>
        </footer>
      )}
    </section>
  )
}

function Column({ title, count, children }: { title: string; count: string; children: React.ReactNode }) {
  return (
    <div className="wpc-col">
      <div className="wpc-col__head"><span className="wpc-col__title">{title}</span><span className="wpc-col__count">{count}</span></div>
      {children}
    </div>
  )
}

const W = { k: 'light' as Kind, warn: true }

function Page() {
  return (
    <AppWindow tab={1} warnings={4}>
      <header className="wpc-header">
        <div>
          <h1 className="wpc-h1">Circuits</h1>
          <p className="wpc-sub">8 circuits, suggested from your devices. Drag a symbol to move it.</p>
        </div>
        <div className="wpc-actions">
          <span className="wp-search"><Search size={14} strokeWidth={1.75} />Search room or device</span>
          <span className="wp-btn" data-ghost><Undo2 size={14} strokeWidth={1.75} />Back to suggestions<span className="wpc-pinned">2 pinned</span></span>
          <span className="wp-btn" data-primary><Plus size={14} strokeWidth={2} />New circuit</span>
        </div>
      </header>

      <div className="wpc-grid">
        <Column title="Lights" count="1 circuit">
          <Card
            code="L1" name="Lighting" meta="NYM-J 3×1.5 · 8 junction boxes · 18 devices"
            rows={[
              { room: 'Living', devices: ['light', 'light', 'switch', 'switch'] },
              { room: 'Kitchen', devices: ['light', 'switch2'] },
              { room: 'Bathroom', devices: ['light', 'lightWall', 'switch'] },
              { room: 'Bedroom 1', devices: ['light', 'switch'] },
              { room: 'Bedroom 2', devices: [W] },
              { room: 'Bedroom 3', devices: ['light', 'switch'] },
              { room: 'Laundry', devices: [W] },
              { room: 'Garage', devices: [W] },
              { room: 'Outdoor', devices: [{ k: 'lightWall', warn: true }] },
            ]}
            warn={{ text: '4 lights have no switch', fix: 'Link switches' }}
          />
          <section className="wpc-add"><Plus size={14} strokeWidth={2} />New lights circuit<span className="wpc-add__hint">for an outdoor or garden group</span></section>
        </Column>

        <Column title="Sockets" count="3 circuits">
          <Card
            code="S1" name="Sockets: living and bedrooms" meta="NYM-J 3×2.5 · 4 junction boxes · 6 sockets"
            rows={[
              { room: 'Living', devices: ['socket', 'socket'] },
              { room: 'Bedroom 1', devices: ['socket', 'socket'] },
              { room: 'Bedroom 2', devices: ['socket'] },
              { room: 'Bedroom 3', devices: ['socket'] },
            ]}
          />
          <Card
            code="S2" name="Sockets: kitchen and wet rooms" meta="NYM-J 3×2.5 · 3 junction boxes · 5 sockets"
            rows={[
              { room: 'Kitchen', devices: ['socket', 'socket', 'socket'] },
              { room: 'Bathroom', devices: ['socket'] },
              { room: 'Living', devices: [{ k: 'socket', pin: true }] },
            ]}
          />
          <Card
            code="S3" name="Sockets: garage and outdoor" meta="NYM-J 3×2.5 · 2 junction boxes · 3 sockets"
            rows={[
              { room: 'Garage', devices: ['socket', { k: 'socket', pin: true }] },
              { room: 'Outdoor', devices: ['socket'] },
            ]}
          />
        </Column>

        <Column title="Appliances" count="4 circuits">
          <section className="wpc-card wpc-list">
            <Row pad={16} lead={<span className="wpc-app"><span className="wp-code">D1</span></span>} title="Washing machine" subtitle="Laundry · own circuit, 1 junction box" meta={<Sym kind="appliance" />} />
            <Row pad={16} lead={<span className="wpc-app"><span className="wp-code">D2</span></span>} title="Cooktop, 3-phase" subtitle="Kitchen · direct from the board" meta={<Sym kind="appliance" />} />
            <Row pad={16} lead={<span className="wpc-app"><span className="wp-code">D3</span></span>} title="Oven" subtitle="Kitchen · direct from the board" meta={<Sym kind="appliance" />} />
            <Row pad={16} lead={<span className="wpc-app"><span className="wp-code">D4</span></span>} title="Dishwasher" subtitle="Kitchen · direct from the board" meta={<Sym kind="appliance" />} />
          </section>
          <section className="wpc-card wpc-empty">
            <div className="wpc-empty__title">Not on a circuit</div>
            <div className="wpc-empty__body">Every device on the plan is on a circuit.</div>
          </section>
        </Column>
      </div>
    </AppWindow>
  )
}

export default function WpCircuits() {
  return (
    <Stage width={1200} height={760} fidelity="realistic" greys="cool" accent="#171717" initial={{}} className="wp-stage">
      {() => <Page />}
    </Stage>
  )
}
