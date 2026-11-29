# Reference calculation: conduit fill

Source: user-supplied method (Hungarian, 2026-11-29), translated. Used by the engine to suggest a conduit size per route segment.

## 1. Formulas

| Quantity | Formula | Unit |
|---|---|---|
| Conduit inner area | `A_conduit = d_inner² · π / 4` | mm² |
| Allowed max area | `A_max = A_conduit · (Max% / 100)` | mm² |
| Total cable area | `A_total = Σ (count · A_cable)` | mm² |
| Effective space with packing gaps | `A_effective = A_total · k_p`, `k_p = 1.35` | mm² |
| Fill ratio | `Fill% = A_total / A_conduit · 100` | % |

**`A_cable` is the cable's outer area**, from its outer diameter `D`: `A_cable = D² · π / 4`. It is *not* the copper cross-section (3 × 2.5 mm² = 7.5 mm²). See the worked example.

## 2. Max fill by cable count

Round cables cannot pack without gaps (`k_p ≈ 1.35`); the limit also leaves air for heat and room to pull through bends.

| Cables in the conduit | Max fill |
|---|---|
| 1 | 53% |
| 2 | 31% (risk of jamming) |
| 3 or more | 40% |

- Corrugated conduit (gégecső): pulling above 35–40% is hard because the ribs add friction.
- Source: US NEC Chapter 9, Table 1, used as common practice. No MSZ standard sets a fill limit (checked 2026-11-29); rule messages cite NEC, not MSZ HD 60364.

## 3. Inputs the engine needs

- Per cable type: outer diameter `D` (catalog data, manufacturer-specific; e.g. NYM-J 3×1.5 ≈ 8.5–9.5 mm, 3×2.5 ≈ 9.5–10.5 mm, 5×2.5 ≈ 11.5–12.5 mm).
- Per conduit size: inner diameter `d_inner` (catalog data, manufacturer- and type-specific; corrugated is smaller than rigid of the same nominal size).
- Per segment: the cable list (count × type) from routing.

## 4. Worked example — 10 × NYM-J 3×2.5 in one trunk

- Using copper area (wrong): `A_total = 10 · 7.5 = 75 mm²` → 23% of an M25 (d ≈ 20.4 mm, 327 mm²). Looks fine, but the cables do not physically fit.
- Using outer area (correct), `D ≈ 10 mm`: `A_cable ≈ 78.5 mm²`, `A_total ≈ 785 mm²`. At 40%, `A_conduit ≥ 1963 mm²` → `d_inner ≥ 50 mm`. Realistic options: several smaller conduits, or a cable tray / open bundle above the insulation.

## 5. Engine output per segment

Smallest catalog conduit (or set of n equal conduits) whose fill ≤ the max for its cable count, with the fill % shown. A suggestion only; the user decides on site.
