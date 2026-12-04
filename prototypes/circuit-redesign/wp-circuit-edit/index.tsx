import { Check as Tick, ChevronRight, X } from 'lucide-react'
import { Bar, Segmented, Stage } from '../../kit'
import { AppWindow, PlanBase } from '../wp-shared/parts'
import './edit.css'

// Redesign concept: editing a Circuit. A still.
// What changed from round 7 (prototype/circuit-list-shadcn):
// - the dialog is two panes, the plan on the left as the main way to pick,
//   the list on the right; no step 2 hiding under the fold for sockets;
// - the "What gets wired" strip is gone: the map draws the route itself,
//   board to box to box, with the new link dashed;
// - markers never sit on room names; the picked socket is ringed and says
//   where it comes from;
// - "on S1" appears once, on the one device that moves, not on every row;
// - the footer says exactly what Save does.

const S = 1.36 // map units to px

type Dot = { x: number; y: number; on?: boolean; picked?: boolean }
const SOCKETS: Dot[] = [
  // S2, on this circuit
  { x: 90, y: 60, on: true }, { x: 160, y: 3, on: true }, { x: 90, y: 128, on: true },
  { x: 334, y: 228, on: true },
  // Living socket 3, just picked from S1
  { x: 186, y: 104, on: true, picked: true },
  // on other circuits
  { x: 262, y: 3 }, { x: 333, y: 62 },
  { x: 342, y: 100 }, { x: 493, y: 100 },
  { x: 420, y: 242 }, { x: 493, y: 200 },
  { x: 3, y: 200 }, { x: 51, y: 120 }, { x: 27, y: 84 },
]
const BOARD = { x: 92, y: 176 }
const BOX = { kitchen: { x: 133, y: 30 }, bath: { x: 270, y: 222 }, living: { x: 214, y: 104 } }

function Map() {
  const p = (v: number) => v * S
  const stub = (a: { x: number; y: number }, b: { x: number; y: number }, k: string) => (
    <line key={k} x1={p(a.x)} y1={p(a.y)} x2={p(b.x)} y2={p(b.y)} className="wpe-stub" />
  )
  return (
    <svg className="wpe-map" width={496 * S + 16} height={245 * S + 16} viewBox={`-8 -8 ${496 * S + 16} ${245 * S + 16}`}>
      <g transform={`scale(${S})`}>
        <PlanBase labels={false} dim={['Garage', 'Bedroom 1', 'Bedroom 2', 'Bedroom 3', 'Laundry']} />
      </g>
      {/* room names at full size, outside the scaled group so they stay 12px */}
      {[
        ['Garage', 27, 170], ['Kitchen', 133, 96], ['Laundry', 133, 214], ['Living', 290, 56],
        ['Bedroom 3', 379, 56], ['Bedroom 2', 459, 56], ['Bathroom', 288, 186], ['Bedroom 1', 418, 196],
      ].map(([n, x, y]) => (
        <text key={n as string} x={p(x as number)} y={p(y as number)} className="wpe-label">{n}</text>
      ))}

      {/* device stubs to their box */}
      {stub(SOCKETS[0], BOX.kitchen, 'a')}
      {stub(SOCKETS[1], BOX.kitchen, 'b')}
      {stub(SOCKETS[2], BOX.kitchen, 'c')}
      {stub(SOCKETS[3], BOX.bath, 'd')}
      {stub(SOCKETS[4], BOX.living, 'e')}

      {/* the route: board → Kitchen box → Bathroom box, and the new hub link to Living */}
      <polyline className="wpe-route" points={`${p(BOARD.x)},${p(BOARD.y)} ${p(165)},${p(BOARD.y)} ${p(165)},${p(BOX.kitchen.y)} ${p(BOX.kitchen.x)},${p(BOX.kitchen.y)}`} />
      <polyline className="wpe-route" points={`${p(165)},${p(150)} ${p(210)},${p(150)} ${p(210)},${p(BOX.bath.y)} ${p(BOX.bath.x)},${p(BOX.bath.y)}`} />
      <polyline className="wpe-route" data-new points={`${p(165)},${p(BOX.kitchen.y)} ${p(BOX.living.x)},${p(BOX.kitchen.y)} ${p(BOX.living.x)},${p(BOX.living.y)}`} />

      {/* boxes and board */}
      {Object.entries(BOX).map(([k, b]) => (
        <rect key={k} x={p(b.x) - 5} y={p(b.y) - 5} width="10" height="10" rx="1.5" className="wpe-box" data-new={k === 'living' || undefined} />
      ))}
      <rect x={p(BOARD.x) - 6} y={p(BOARD.y) - 6} width="12" height="12" rx="1.5" className="wpe-board" />

      {/* sockets */}
      {SOCKETS.map((d, i) => (
        <g key={i}>
          {d.picked && <circle cx={p(d.x)} cy={p(d.y)} r="11" className="wpe-ring" />}
          <circle cx={p(d.x)} cy={p(d.y)} r="5" className="wpe-dot" data-on={d.on || undefined} />
        </g>
      ))}

      {/* callout for the picked socket */}
      <g transform={`translate(${p(214) + 14}, ${p(104) - 11})`}>
        <rect x="0" y="0" width="92" height="22" rx="11" className="wpe-callout" />
        <text x="46" y="11.5" className="wpe-callout__text">from S1</text>
      </g>
    </svg>
  )
}

function Box({ on }: { on?: boolean }) {
  return <span className="wpe-cb" data-on={on || undefined}>{on && <Tick size={11} strokeWidth={3} />}</span>
}

function Item({ name, on, tag }: { name: string; on?: boolean; tag?: string }) {
  return (
    <div className="wpe-item" data-picked={tag ? '' : undefined}>
      <Box on={on} />
      <span className="wpe-item__name">{name}</span>
      {tag && <span className="wpe-tag">{tag}</span>}
    </div>
  )
}

function Group({ room, children }: { room: string; children: React.ReactNode }) {
  return (
    <div className="wpe-group">
      <div className="wpe-group__room">{room}</div>
      {children}
    </div>
  )
}

function Dialog() {
  return (
    <div className="wpe-dialog">
      <header className="wpe-head">
        <span className="wp-code">S2</span>
        <span className="wpe-name">Sockets: kitchen and wet rooms<span className="wpe-caret" /></span>
        <span className="wpe-feeds">
          <span className="wpe-feeds__label">Feeds</span>
          <Segmented items={['Sockets', 'Lights']} value={0} className="wpe-seg" />
        </span>
        <span className="wpe-close"><X size={16} strokeWidth={1.75} /></span>
      </header>

      <div className="wpe-body">
        <section className="wpe-left">
          <div className="wpe-left__hint">Click a socket on the plan to add or remove it.</div>
          <Map />
          <div className="wpe-legend">
            <span><i className="wpe-lg wpe-lg--on" />on this circuit</span>
            <span><i className="wpe-lg" />on another circuit</span>
            <span><i className="wpe-lg wpe-lg--box" />junction box</span>
            <span><i className="wpe-lg wpe-lg--board" />main board</span>
            <span><i className="wpe-lg wpe-lg--new" />new link</span>
          </div>
        </section>

        <section className="wpe-right">
          <div className="wpe-right__head">
            <span className="wpe-right__title">Sockets</span>
            <span className="wpe-right__count">5 on this circuit</span>
          </div>
          <div className="wpe-list">
            <Group room="Kitchen">
              <Item name="Socket 1" on />
              <Item name="Socket 2" on />
              <Item name="Socket 3" on />
            </Group>
            <Group room="Bathroom">
              <Item name="Socket" on />
            </Group>
            <Group room="Living">
              <Item name="Socket 1" />
              <Item name="Socket 2" />
              <Item name="Socket 3" on tag="moves from S1" />
            </Group>
            <div className="wpe-more">
              <span>Bedrooms, garage and outdoor</span>
              <span className="wpe-more__n">7 sockets <ChevronRight size={14} strokeWidth={1.75} /></span>
            </div>
          </div>
        </section>
      </div>

      <footer className="wpe-foot">
        <span className="wpe-summary"><b>Save</b> moves Living socket 3 from S1 to this circuit and adds 1 junction box.</span>
        <span className="wp-btn">Cancel</span>
        <span className="wp-btn" data-primary>Save</span>
      </footer>
    </div>
  )
}

function Behind() {
  // The Circuits page, quiet behind the scrim
  return (
    <AppWindow tab={1} warnings={4}>
      <div className="wpe-behind">
        <Bar w={120} h={16} />
        <div className="wpe-behind__grid">
          {[0, 1, 2].map((c) => (
            <div key={c} className="wpe-behind__card">
              {[160, 220, 190, 140, 200, 170, 210, 150, 190, 130, 180, 200, 160, 210, 140, 190, 170, 200, 150, 210, 180, 140, 190, 160, 200, 170].map((w, i) => <Bar key={i} w={w} />)}
            </div>
          ))}
        </div>
      </div>
    </AppWindow>
  )
}

export default function WpCircuitEdit() {
  return (
    <Stage width={1200} height={760} fidelity="realistic" greys="cool" accent="#171717" initial={{}} className="wp-stage">
      {() => (
        <>
          <Behind />
          <div className="wpe-scrim" />
          <Dialog />
        </>
      )}
    </Stage>
  )
}
