import type { ReactNode } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, ChevronRight, ChevronsUpDown, GripVertical, X } from 'lucide-react'
import { Stage } from '../../kit'
import { AppWindow, PlanBase, ROOMS, Sym, type Kind } from '../wp-shared/parts'
import './diagram.css'

// Redesign concept: the Circuit diagram tab. A still.
// What changed from round 7 (prototype/circuit-list-shadcn):
// - an outliner with indent guides, not bordered pills on a dotted canvas;
// - a box's place in the cable run is its number (1, 2, 3…), so the
//   "Feeder" / "Hub link" pill on every row is gone; "feeder" is said once;
// - devices are icon + name text, switching is one muted line under them;
// - the inspector is docked on the right, not floating over the tree, and its
//   locator map is big enough to read;
// - "Not on a circuit" is a pill in the toolbar, not a 240px empty column.

type Dev = { k: Kind; name: string }

function Indent({ depth, last }: { depth: number; last?: boolean }) {
  return (
    <>
      {Array.from({ length: depth }, (_, i) => (
        <span key={i} className="wpd-indent" data-end={(last && i === depth - 1) || undefined} />
      ))}
    </>
  )
}

function Devices({ devs, chain }: { devs: Dev[]; chain?: boolean }) {
  return (
    <span className="wpd-devs">
      {devs.map((d, i) => (
        <span key={i} className="wpd-devwrap">
          {i > 0 && (chain ? <ArrowRight className="wpd-chain" size={12} strokeWidth={1.75} /> : <span className="wpd-sep" />)}
          <span className="wpd-dev"><Sym kind={d.k} size={18} />{d.name}</span>
        </span>
      ))}
    </span>
  )
}

function BoxRow({ n, room, devs, note, warn, chain, selected, feeder, last }: { n: number; room: string; devs: Dev[]; note?: string; warn?: string; chain?: boolean; selected?: boolean; feeder?: boolean; last?: boolean }) {
  return (
    <div className="wpd-row" data-sel={selected || undefined} data-two={note ? '' : undefined}>
      <span className="wpd-grip">{selected && <GripVertical size={14} strokeWidth={1.75} />}</span>
      <Indent depth={2} last={last} />
      <span className="wpd-num">{n}</span>
      <span className="wpd-box"><Sym kind="box" size={18} />{room} box</span>
      <span className="wpd-main">
        <span className="wpd-line">
          <Devices devs={devs} chain={chain} />
          {warn && <span className="wpd-warn">{warn}</span>}
          {feeder && <span className="wpd-feeder">feeder from the board</span>}
        </span>
        {note && <span className="wpd-note">{note}</span>}
      </span>
    </div>
  )
}

function CircuitRow({ code, name, meta, open, last }: { code: string; name: string; meta: string; open?: boolean; last?: boolean }) {
  return (
    <div className="wpd-row wpd-row--circuit">
      <span className="wpd-grip" />
      <Indent depth={1} last={last} />
      <span className="wpd-chev">{open ? <ChevronDown size={14} strokeWidth={2} /> : <ChevronRight size={14} strokeWidth={2} />}</span>
      <span className="wp-code">{code}</span>
      <span className="wpd-cname">{name}</span>
      <span className="wpd-meta">{meta}</span>
    </div>
  )
}

const L = (name: string): Dev => ({ k: 'light', name })
const Sw = (name: string): Dev => ({ k: 'switch', name })
const So = (name: string): Dev => ({ k: 'socket', name })

function Tree() {
  return (
    <div className="wpd-tree">
      <div className="wpd-row wpd-row--board">
        <span className="wpd-grip" />
        <span className="wpd-chev"><ChevronDown size={14} strokeWidth={2} /></span>
        <span className="wpd-boardsym"><Sym kind="board" size={18} /></span>
        <span className="wpd-cname">Main board</span>
        <span className="wpd-meta">Laundry · 8 circuits</span>
      </div>

      <CircuitRow code="L1" name="Lighting" meta="NYM-J 3×1.5 · 8 boxes" open />
      <BoxRow n={1} room="Garage" devs={[L('Light')]} warn="no switch" feeder />
      <BoxRow n={2} room="Laundry" devs={[L('Light')]} warn="no switch" />
      <BoxRow n={3} room="Living" devs={[L('Light 1'), L('Light 2'), Sw('Switch 1'), Sw('Switch 2')]} note="Lights switched by Switch 1 + Switch 2, two-way" selected />
      <BoxRow n={4} room="Bathroom" devs={[L('Light'), Sw('Switch')]} />
      <BoxRow n={5} room="Bedroom 1" devs={[L('Light'), Sw('Switch')]} />
      <BoxRow n={6} room="Bedroom 3" devs={[L('Light'), Sw('Switch')]} />
      <BoxRow n={7} room="Bedroom 2" devs={[L('Light')]} warn="no switch" />
      <BoxRow n={8} room="Kitchen" devs={[L('Light'), { k: 'switch2', name: 'Switch, 2 gangs' }]} note="Light switched by gang 1 · gang 2 not linked" last />

      <CircuitRow code="S1" name="Sockets: living and bedrooms" meta="NYM-J 3×2.5 · 4 boxes" open />
      <BoxRow n={1} room="Living" devs={[So('Socket 3'), So('Socket 1'), So('Socket 2')]} chain feeder />
      <BoxRow n={2} room="Bedroom 1" devs={[So('Socket 2'), So('Socket 1')]} chain />
      <BoxRow n={3} room="Bedroom 3" devs={[So('Socket')]} />
      <BoxRow n={4} room="Bedroom 2" devs={[So('Socket')]} last />

      <CircuitRow code="S2" name="Sockets: kitchen and wet rooms" meta="3 boxes · 5 sockets" />
      <CircuitRow code="S3" name="Sockets: garage and outdoor" meta="2 boxes · 3 sockets" />
      <CircuitRow code="D1" name="Washing machine" meta="1 box · 1 device" />
      <CircuitRow code="D2" name="Cooktop, 3-phase" meta="direct from the board" last />
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="wpd-sec">
      <div className="wpd-sec__title">{title}</div>
      {children}
    </section>
  )
}

const LIVING = ROOMS.find((r) => r.name === 'Living')!

function Locator() {
  const others = ROOMS.filter((r) => r.name !== 'Living').map((r) => r.name)
  return (
    <svg className="wpd-map" viewBox="-6 -6 508 257" aria-hidden>
      <PlanBase dim={others} labels={false} />
      <path d={LIVING.d} className="wpd-map__focus" />
      {ROOMS.map((r) => (
        <text key={r.name} x={r.label[0]} y={r.label[1]} className="wp-plan__label" data-on={r.name === 'Living' || undefined}>{r.name}</text>
      ))}
      {/* the Living box and the four devices it joins */}
      <rect x="250" y="128" width="20" height="20" rx="3" className="wpd-map__box" />
      <circle cx="225" cy="40" r="6" className="wpd-map__dev" />
      <circle cx="300" cy="40" r="6" className="wpd-map__dev" />
      <circle cx="190" cy="110" r="4" className="wpd-map__dev" />
      <circle cx="330" cy="110" r="4" className="wpd-map__dev" />
    </svg>
  )
}

function Inspector() {
  return (
    <aside className="wpd-insp">
      <header className="wpd-insp__head">
        <span className="wpd-insp__sym"><Sym kind="box" size={20} /></span>
        <div className="wpd-insp__titles">
          <div className="wpd-insp__title">Living box</div>
          <div className="wpd-insp__meta">L1 Lighting · box 3 of 8</div>
        </div>
        <span className="wpd-x"><X size={15} strokeWidth={1.75} /></span>
      </header>

      <Section title="In this box">
        <div className="wpd-list">
          <span className="wpd-item"><Sym kind="light" size={18} />Light 1</span>
          <span className="wpd-item"><Sym kind="light" size={18} />Light 2</span>
          <span className="wpd-item"><Sym kind="switch" size={18} />Switch 1</span>
          <span className="wpd-item"><Sym kind="switch" size={18} />Switch 2</span>
        </div>
      </Section>

      <Section title="Switch links">
        <div className="wpd-links">
          <div className="wpd-link"><span className="wpd-link__from">Switch 1</span><ArrowRight size={12} strokeWidth={1.75} /><span>Light 1, Light 2</span></div>
          <div className="wpd-link"><span className="wpd-link__from">Switch 2</span><ArrowRight size={12} strokeWidth={1.75} /><span>Light 1, Light 2</span></div>
          <div className="wpd-link__note">Two-way: either switch turns both lights on.</div>
        </div>
      </Section>

      <Section title="On the plan">
        <Locator />
      </Section>

      <footer className="wpd-insp__foot">
        <span className="wp-btn"><ArrowUp size={14} strokeWidth={1.75} />Move up</span>
        <span className="wp-btn"><ArrowDown size={14} strokeWidth={1.75} />Move down</span>
      </footer>
    </aside>
  )
}

function Page() {
  return (
    <AppWindow tab={2} warnings={4}>
      <div className="wpd-split">
        <div className="wpd-pane">
          <header className="wpd-toolbar">
            <span className="wpd-h1">Board tree</span>
            <span className="wpd-pill">Not on a circuit: 0</span>
            <span className="wpd-hint">Drag a box or device to change the order.</span>
            <span className="wp-btn" data-ghost><ChevronsUpDown size={14} strokeWidth={1.75} />Expand all</span>
          </header>
          <Tree />
        </div>
        <Inspector />
      </div>
    </AppWindow>
  )
}

export default function WpCircuitDiagram() {
  return (
    <Stage width={1200} height={760} fidelity="realistic" greys="cool" accent="#171717" initial={{}} className="wp-stage">
      {() => <Page />}
    </Stage>
  )
}
