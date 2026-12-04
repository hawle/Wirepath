import type { ReactNode } from 'react'
import { Redo2, Undo2, History, ChevronDown } from 'lucide-react'
import { Window } from '../../kit'
import './wp.css'

// Shared pieces for the Wirepath redesign stills (wp-circuits, wp-circuit-edit,
// wp-circuit-diagram): the app's shadcn look (neutral greys, near-black primary,
// amber warnings, system font 13px), Wirepath's plan symbols and its logo.

export type Kind = 'socket' | 'light' | 'lightWall' | 'switch' | 'switch2' | 'appliance' | 'box' | 'board'

/** Wirepath's plan symbols (DIN EN 60617-11), from devices/symbolShapes.ts */
export function Sym({ kind, size = 22 }: { kind: Kind; size?: number }) {
  const body = (() => {
    switch (kind) {
      case 'light':
        return (<><circle cx="0" cy="-7" r="7" /><path d="M-5,-12L5,-2M5,-12L-5,-2" /></>)
      case 'lightWall':
        return (<><path d="M0,0V-3" /><circle cx="0" cy="-9" r="6" /><path d="M-4.2,-13.2L4.2,-4.8M4.2,-13.2L-4.2,-4.8" /></>)
      case 'socket':
        return <path d="M0,0V-4M-7,-4H7M-7,-4A7,7 0 0 1 7,-4" />
      case 'switch':
        return (<><circle className="wp-solid" cx="0" cy="-6" r="2.6" /><path d="M0,-6L6,-14L9,-12" /></>)
      case 'switch2':
        return (<><circle className="wp-solid" cx="0" cy="-6" r="2.6" /><path d="M0,-6L6,-14L9,-12M0,-6L-6,-14L-9,-12" /></>)
      case 'appliance':
        return (<><path d="M0,0V-3" /><rect x="-7" y="-13" width="14" height="10" /><path d="M-7,-3L7,-13" /></>)
      case 'box':
        return <rect x="-6" y="-13" width="12" height="12" rx="1.5" />
      case 'board':
        return (<><rect x="-7" y="-14" width="14" height="14" rx="1.5" className="wp-solid" /></>)
    }
  })()
  return (
    <svg className="wp-sym" width={size} height={size} viewBox="-11 -18 22 22" aria-hidden>
      {body}
    </svg>
  )
}

export function Logo() {
  return (
    <span className="wp-logo">
      <svg width="20" height="20" viewBox="0 0 64 64" aria-hidden>
        <path d="M9 24 V38 a11.5 11.5 0 0 0 23 0 V30 M32 38 a11.5 11.5 0 0 0 23 0 V24" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="26" y="12" width="12" height="12" rx="2" fill="var(--wp-brand)" />
      </svg>
      <span className="wp-logotype">wirepath</span>
    </span>
  )
}

const TABS = ['Plan', 'Circuits', 'Circuit diagram', '3D']

/** The app window: logo and project on the left, the main tabs in the middle, history on the right. */
export function AppWindow({ tab, warnings, children }: { tab: number; warnings?: number; children: ReactNode }) {
  const lead = (
    <div className="wp-lead">
      <Logo />
      <span className="wp-project">Sample house <ChevronDown size={13} strokeWidth={1.75} /></span>
      <span className="wp-level">Ground floor <ChevronDown size={13} strokeWidth={1.75} /></span>
    </div>
  )
  const toolbar = (
    <div className="wp-tools">
      <span className="wp-icon-btn"><History size={15} strokeWidth={1.75} /></span>
      <span className="wp-icon-btn"><Undo2 size={15} strokeWidth={1.75} /></span>
      <span className="wp-icon-btn" data-off><Redo2 size={15} strokeWidth={1.75} /></span>
    </div>
  )
  return (
    <Window lead={lead} toolbar={toolbar} className="wp-window" body={{ className: 'wp-body' }}>
      <nav className="wp-maintabs">
        {TABS.map((t, i) => (
          <span key={t} className="wp-maintab" data-on={i === tab || undefined}>
            {t}
            {t === 'Circuits' && warnings ? <span className="wp-maintab__count">{warnings}</span> : null}
          </span>
        ))}
      </nav>
      {children}
    </Window>
  )
}

/** The sample house, ground floor, in map units (1 unit ≈ 2.2 cm). */
export const ROOMS: { name: string; d: string; label: [number, number] }[] = [
  { name: 'Garage', d: 'M0 87H54V242H0Z', label: [27, 170] },
  { name: 'Kitchen', d: 'M87 0H180V153H87Z', label: [133, 76] },
  { name: 'Laundry', d: 'M87 156H180V245H87Z', label: [133, 204] },
  { name: 'Living', d: 'M183 0H336V125H496V155H236V245H183Z', label: [262, 82] },
  { name: 'Bedroom 3', d: 'M339 0H419V122H339Z', label: [379, 56] },
  { name: 'Bedroom 2', d: 'M422 0H496V122H422Z', label: [459, 56] },
  { name: 'Bathroom', d: 'M239 158H337V245H239Z', label: [288, 196] },
  { name: 'Bedroom 1', d: 'M340 158H496V245H340Z', label: [418, 196] },
]

/** A quiet floor plan: walls as thin lines, room names in the room's centre. */
export function PlanBase({ labels = true, dim }: { labels?: boolean; dim?: string[] }) {
  return (
    <g className="wp-plan">
      {ROOMS.map((r) => (
        <path key={r.name} d={r.d} className="wp-plan__room" data-dim={dim?.includes(r.name) || undefined} />
      ))}
      {labels && ROOMS.map((r) => (
        <text key={r.name} x={r.label[0]} y={r.label[1]} className="wp-plan__label" data-dim={dim?.includes(r.name) || undefined}>{r.name}</text>
      ))}
    </g>
  )
}
