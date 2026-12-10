# Research: MÜ II and MÜ III conduit sizes

Ticket: [#239](https://github.com/hawle/Wirepath/issues/239), map [#226](https://github.com/hawle/Wirepath/issues/226). Written 2026-12-08. Feeds [#230](https://github.com/hawle/Wirepath/issues/230). Context: [#238](https://github.com/hawle/Wirepath/issues/238) (everything runs in conduit, attic and walls; no corrugated conduit) and the earlier cable research on branch `research/hu-cable-types` (MEE memo: attic wiring in conduit of **at least medium** mechanical duty).

Question: what sizes and rules do the Hungarian rigid PVC installation pipes MÜ II and MÜ III have, and how should Wirepath's conduit catalog and fill calculation use them?

Anything not confirmed by a primary source is marked `verify`.

## Answer in short

- **There are three MÜ grades, and MÜ III is the weakest, not the strongest.** MÜ I is thick-walled, **medium** duty (750 N, EN 61386 class 3). MÜ II is **light** duty (320 N, class 2). MÜ III is thin-walled, cold-bendable, tested at only 125 N (below "light"; it matches class 1, "very light"). The ticket's working assumption "MÜ II light vs MÜ III medium" is wrong.
- **The MEE attic rule ("at least medium duty") is met only by MÜ I** (today sold as Dietzel Univolt UPRM Turbo and similar, 750 N, classification 33311). MÜ II (320 N) and MÜ III (125 N) do not meet it.
- **MÜ II and MÜ III use different size systems.** MÜ II today is metric: the size is the **outer** diameter (16, 20, 25, 32, 40, 50 mm, to EN 60423). MÜ III keeps the old Hungarian sizes, where the size is the **inner** diameter: 11, 13.5, 16, 23, 29, 36, 48. So MÜ II has no 11 or 13.5, and MÜ III has no 20, 25, 32, 40 or 50.
- **Sold lengths:** MÜ II comes in 3 m sticks (Dietzel also 2 m; Gewiss 2.5 m) with a socket (tok) on one end. MÜ III comes in 2.5 m sticks, plain ends, sold in bundles of 50 or 100 m.
- **The fill method in `docs/reference/conduit-fill.md` applies unchanged**, using the inner diameter. The rigid inner diameters are larger than the corrugated defaults, but MÜ III 11 is too small even for one NYM-J 3×1.5.

## 1. What the grades mean

| Grade | HU description | Wall | Compression | EN 61386 duty (class) | Bending | Ends | Recommended use (manufacturer) |
|---|---|---|---|---|---|---|---|
| **MÜ I** ("vastagfalú merev") | thick-walled rigid | thick (1.5 to 2.6 mm on the old sizes) | 750 N | **medium (3)**; Dietzel UPRM Turbo code **33311** | hot only (90 °C, with a spring or rubber insert) | today: socket on one end; old type: plain, joined with a coupler (karmantyú) | in walls and concrete, surface mounted, damp and dusty rooms; "protection for cables at medium mechanical stress" |
| **MÜ II** ("közepes falvastagságú") | medium wall, rigid | about 1.1 to 2.5 mm | 320 N | **light (2)**; Dietzel VRM Turbo code **22211**; VSZM "MüV II" class 2 compression, 2 impact | hot only | socket on one end (tokos) | flush (under plaster), surface mounted, on wood, hollow walls; **not** in concrete or screed |
| **MÜ III** ("vékonyfalú hajlítható") | thin-walled, bendable | 0.5 to 1.1 mm | 125 N (less than 10 % permanent flattening) | not classified under EN 61386 in the source; 125 N is the **very light (1)** test force (`verify` that any maker declares it) | **cold**, with a bending insert and bending bed (sizes 11 to 16) | plain; joined by cold-expanding one end with an expander (csőtágító tüske) | in a wall chase (falhorony) or above a suspended ceiling, where no strong mechanical impact can hit it |

The EN 61386-1 classification code's first two digits are compression and impact: 1 very light, 2 light, 3 medium, 4 heavy, 5 very heavy. The codes 22211 (VRM) and 33311 (UPRM) and their "Light (Class 2)" and "Medium (class 3)" labels are from Dietzel's datasheets. The force for each class (125 / 320 / 750 / 1250 / 4000 N) is the standard's; Dietzel's sheets state > 320 N and > 750 N for classes 2 and 3 (the full table: `verify` against EN 61386-1 Table 1, the standard itself was not read).

Hungarian shops label products by grade: Dietzel UPRM Turbo is sold as "MÜ I. >750N", VRM Turbo as "MÜ II. >320N", Gewiss RK9 as "MÜ-II … 320N". One exception: a Courbi 20 mm pipe rated 750 N/5 cm is listed as "MÜ II" (Schön-Vill). Wirepath should go by the compression rating, not the shop label.

The old national standard behind the MÜ names is MSZ 9850 (MÜ I: MSZ 9850/2-1980); the makers' sheets cite it next to MSZ EN 50086 (the predecessor of EN 61386).

## 2. MÜ II sizes (metric, light duty, 320 N)

Inner diameter from the Dietzel Univolt VRM Turbo LG datasheet (2024-03-25), the maker HU shops sell most. Other makers in brackets.

| Nominal | Exists? | Outer Ø (mm) | Inner Ø (mm) | Wall (mm, derived) | Sold length | Availability (HU) |
|---|---|---|---|---|---|---|
| 11 | **no** (metric range starts at 16) | — | — | — | — | — |
| 13.5 | **no** | — | — | — | — | — |
| 16 | yes | 16.0 | **13.7** (Budvill 14.0; Isofix EL-F 14.3) | 1.15 | 3 m (111 m bundle); 2 m (74 m); Gewiss 2.5 m (75 m) | stocked (Dietzel 084195, Gewiss AS09321, Budvill) |
| 20 | yes | 20.0 | **17.4** (Budvill 17.8; Isofix 18.3) | 1.3 | 3 m (111 m); 2 m (74 m); Gewiss 2.5 m (75 m) | stocked (Dietzel 084196, Gewiss AS09322, Elettrocanali TG2020B LSZH) |
| 25 | yes | 25.0 | **22.1** (Budvill 22.6; Isofix 22.6) | 1.45 | 3 m (57 m); 2 m (38 m); Gewiss 2.5 m (75 m) | stocked (Dietzel 084197, Gewiss AS09323, Elettrocanali TG1225B) |
| 32 | yes | 32.0 | **28.6** (Budvill 29.4; Isofix 29.4) | 1.7 | 3 m (57 m); 2 m (38 m); Gewiss 2.5 m (25 m) | stocked (Dietzel 084198, Gewiss AS09324, Elettrocanali TG1232B) |
| 40 | yes | 40.0 | **35.8** (Budvill, Pipelife 37.0; Isofix 37.0) | 2.1 | 3 m (21 m); 2 m (14 m) | stocked (Dietzel 084199, Pipelife, Budvill, Elettrocanali TG1240B) |
| 50 | yes | 50.0 | **45.1** (Pipelife, Isofix 46.4) | 2.45 | 3 m (21 m) | Dietzel 084200 stocked; Pipelife 50 to order |

The EN 60423 minimum inner diameters for this OD range (as quoted by the VSZM "MüV" sheet) are 12.5 (16), 16.5 (20), 20.5 (25), 27.5 (32), 35.5 (40). Every maker above is above them; Dietzel is the smallest, so it is the safe choice for fill. A larger-bore maker gives a little more room, never less.

## 3. MÜ III sizes (old HU sizes, thin wall, 125 N)

Outer diameter and wall from the Elektro Profi catalogue (2007) and the VSZM sheet (via R-Vill); both agree. In the VSZM sheet, the nominal size **is** the minimum inner diameter.

| Nominal | Exists? | Outer Ø (mm) | Inner Ø (mm) | Wall (mm) | Sold length | Availability (HU) |
|---|---|---|---|---|---|---|
| 11 | yes | 12.1 | **11.0** min (11.1 from OD − 2 × wall) | 0.5 | 2.5 m sticks | listed by HU shops (`verify` stock) |
| 13.5 | yes | 14.6 | **13.5** min (13.6) | 0.5 | 2.5 m, 100 m bundle | stocked (e.g. vilszershop MÜA-CSO0008) |
| 16 | yes | 17.2 | **16.0** min (16.2) | 0.5 | 2.5 m | listed (`verify` stock) |
| 20 | **no**; nearest 23 | — | — | — | — | — |
| 23 | yes | 24.4 | **23.0** | 0.7 | 2.5 m; 50 m bundle | stocked (Mixvill "PEP MŰ-III 23") |
| 25 | **no**; nearest 23 or 29 | — | — | — | — | — |
| 29 | yes | 30.8 | **29.0** | 0.9 | 2.5 m; 50 m bundle | stocked (Mixvill) |
| 32 | **no**; nearest 29 or 36 | — | — | — | — | — |
| 36 | yes | 38.2 | **36.0** | 1.1 | 2.5 m; 50 m bundle | stocked (Mixvill) |
| 40 | **no**; nearest 36 | — | — | — | — | — |
| 48 | yes (VSZM sheet only) | 50.6 | **48.0** | ~1.3 (derived) | 2.5 m | `verify` (no shop listing found) |
| 50 | **no**; nearest 48 | — | — | — | — | — |

Shop listings disagree with these figures by up to 1 mm (e.g. "13.5: 15 / 13 mm", "16: 18 / 15 mm", "11: 13 / 10 mm" on price-comparison pages). The maker sheet figures are used here; `verify` against the maker of the batch bought.

## 4. Which grade goes where in a house

| Place | Grade | Why |
|---|---|---|
| **Attic** (cable runs across the ceiling, in or above insulation) | **MÜ I** (750 N, medium), or cable tray | MEE Villamos Biztonsági Munkabizottság memo, 2024 October, q. 8: attic wiring, if unavoidable, "rögzített legyen és mechanikailag védett legyen. Szerelés védőcsővel (ami legalább közepes mechanikai igénybevételnek megfelel), kábeltálcán történjen." Medium = class 3 = MÜ I. MÜ II does not qualify. |
| **Walls, in a chase under plaster** (horizontal zones, Drops and Device stubs) | **MÜ III** (cheap, cold-bendable) or MÜ II | MÜ III: "falhoronyban, vagy álmenyezet fölé" where no strong mechanical impact can reach it (VSZM). MÜ II: flush and surface mounting, hollow walls, wood (Dietzel VRM). |
| **Walls, surface mounted** (cellar, garage, workshop) | MÜ II, or MÜ I where knocks are likely | Dietzel VRM: surface mounted "True"; MÜ I for medium stress. |
| **In concrete or screed** (floor slab, poured walls) | **MÜ I** | Dietzel: VRM concrete "False", screed "False"; UPRM both "True". |
| **Outdoors / UV** | UV-rated MÜ I (e.g. UPRM Turbo FEK UV, black) | VRM and UPRM LG: outdoor "False". Out of scope for v1. |

A Drop from the attic into a wall therefore changes grade at the ceiling: MÜ I in the attic, MÜ III (or MÜ II) in the wall chase. Whether HU electricians actually run MÜ I through the ceiling into the chase or join to MÜ III above the ceiling: `verify` (no source found).

## 5. Fittings

| Fitting | MÜ I / MÜ II (socketed) | MÜ III (plain ends) |
|---|---|---|
| Joint between sticks | none: each stick has a moulded-on socket (tok) | none: one end is cold-expanded with a csőtágító tüske (sizes 11 to 16) and the next stick pushed in |
| Coupler (karmantyú) | only to join cut ends (Dietzel/Isofix SMSKu, packs of 10 to 100; old MÜ I.k. couplers 60 to 80 mm long) | not used in practice (`verify` for 23 to 48, where no expander is listed) |
| Bend | hot bend with a spring, or a ready bend (csatlakozó ív SBSKu, könyökcső MÜ I.kö., R 85 mm up to 21, R 141 mm from 29) | cold bend with bending insert and bed (11 to 16); larger sizes `verify` |
| Clamp (csőbilincs, e.g. clipfix) | needed for surface and attic runs | not needed in a chase (the plaster holds it) |
| Draw tape (behúzószalag) | a tool, 5 to 30 m, not a per-run material | same |

For a BOM: count **sticks** (length ÷ stick length, rounded up per run), and for MÜ I / MÜ II **bends** where a route turns and **clamps** on surface and attic runs. Couplers do not need counting for socketed pipe. Clamp spacing for rigid PVC: no HU source found (`verify`; a common figure is about 0.6 to 0.8 m). Boxes are already counted as devices and junction boxes.

## 6. Does the fill method still apply?

Yes. `docs/reference/conduit-fill.md` computes fill from the conduit's **inner diameter** and the cables' outer diameters; nothing in it is specific to corrugated conduit. Two notes:

- The corrugated-only remark (pulling above 35 to 40 % is hard because of the ribs) does not apply to smooth rigid pipe. Dietzel's "Turbo" pipes have a sectional inner corrugation that reduces pulling friction.
- The NEC limits (53 / 31 / 40 %) are for the pipe's inner area, so they apply as written. Bends between pull points matter more in rigid pipe (NEC limits the total to 360° between pull points; not checked for HU practice, `verify`).

Quick check with Prysmian NYM-J diameters (8.5 mm 3×1.5, 9.7 mm 3×2.5, 9.9 mm 5×1.5, 11.4 mm 5×2.5):

| Pipe (inner Ø) | 1 × 3×1.5 | 1 × 3×2.5 | 1 × 5×2.5 | 2 × 3×1.5 |
|---|---|---|---|---|
| MÜ III 11 (11.0) | 60 % **too full** | 78 % too full | — | — |
| MÜ III 13.5 (13.5) | 40 % ok | 52 % ok (limit 53 %) | 71 % too full | 79 % too full |
| MÜ III 16 (16.0) | 28 % ok | 37 % ok | 51 % ok | 56 % too full |
| MÜ II 16 (13.7) | 38 % ok | 50 % ok | 69 % too full | 77 % too full |
| MÜ II 20 (17.4) | 24 % ok | 31 % ok | 43 % ok | 48 % too full (limit 31 %) |

So the smallest pipe for a single house cable is MÜ III 13.5 or MÜ II 16; MÜ III 11 is only useful for single cores (H07V-U).

## 7. What this means for Wirepath

1. **Replace the corrugated defaults with rigid MÜ pipe**, and add a `duty` to ConduitType: `"very-light" | "light" | "medium"` (EN 61386 classes 1 to 3). Keep `kind: "rigid"`; drop the corrugated entries per #238.
2. **The attic needs MÜ I, not MÜ II.** The conduit suggestion for attic segments should only pick `duty: "medium"` pipes; wall segments (Drops, Device stubs, wall zones) may pick any. A rule could warn when an attic segment's chosen conduit is below medium.
3. **The nominal number means different things.** For MÜ III it is the inner diameter, for MÜ I/II the outer. Show the name ("MÜ III 13,5", "MÜ II 20") and let `innerDiameterMm` drive fill; never compare nominals across grades.
4. **Add `soldLengthM`** (3 for MÜ I/II, 2.5 for MÜ III) so the BOM counts sticks.
5. **Drop MÜ III 11 and 48 from the defaults** (11 holds no house cable; 48 has no shop listing). Drop MÜ III 36 too if the user prefers MÜ II for large wall runs.

Proposed default catalog (inner Ø from the smallest-bore maker found, so fill errs on the safe side):

| id | name | nominal | innerDiameterMm | duty | soldLengthM |
|---|---|---|---|---|---|
| `mu3-13.5` | MÜ III 13,5 | 13.5 | 13.5 | very-light | 2.5 |
| `mu3-16` | MÜ III 16 | 16 | 16.0 | very-light | 2.5 |
| `mu3-23` | MÜ III 23 | 23 | 23.0 | very-light | 2.5 |
| `mu3-29` | MÜ III 29 | 29 | 29.0 | very-light | 2.5 |
| `mu3-36` | MÜ III 36 | 36 | 36.0 | very-light | 2.5 |
| `mu2-16` | MÜ II 16 | 16 | 13.7 | light | 3 |
| `mu2-20` | MÜ II 20 | 20 | 17.4 | light | 3 |
| `mu2-25` | MÜ II 25 | 25 | 22.1 | light | 3 |
| `mu2-32` | MÜ II 32 | 32 | 28.6 | light | 3 |
| `mu2-40` | MÜ II 40 | 40 | 35.8 | light | 3 |
| `mu2-50` | MÜ II 50 | 50 | 45.1 | light | 3 |
| `mu1-16` | MÜ I 16 | 16 | 13.0 | medium | 3 |
| `mu1-20` | MÜ I 20 | 20 | 16.8 | medium | 3 |
| `mu1-25` | MÜ I 25 | 25 | 21.4 | medium | 3 |
| `mu1-32` | MÜ I 32 | 32 | 27.8 | medium | 3 |
| `mu1-40` | MÜ I 40 | 40 | 35.4 | medium | 3 |
| `mu1-50` | MÜ I 50 | 50 | 44.3 | medium | 3 |

MÜ I figures are Dietzel UPRM Turbo LG (metric, socketed). The old MÜ I sizes (11 to 42, where "11" has an 18.4 mm OD and 15.4 mm bore) are still listed by some shops (e.g. "MÜ-I 36", 2.5 m sticks); they are not in the proposal because the metric pipe has replaced them (`verify` with the user which one they buy).

## Sources

Primary (manufacturer datasheets and maker sheets):
- Dietzel Univolt, *VRM Turbo LG 2M* data sheet, 2024-03-25 (MÜ II; classification 22211, > 320 N, sizes, inner Ø, packs, application areas): https://www.dietzel-univolt.com/media/VRM_Turbo_HG_en.pdf
- Dietzel Univolt, *UPRM Turbo LG 2M* data sheet, 2024-03-25 (MÜ I; classification 33311, > 750 N, sizes, inner Ø, application areas): https://www.dietzel-univolt.com/media/UPRM_Turbo_HG_en.pdf
- VSZM Kft. product sheets for MÜ III, MÜ I, MüV I/II, MÜ I couplers and elbows (standards VSZM TS 06.30/2001, MSZ 9850, MSZ EN 50086; dimensions, 125 N / 750 N tests, bending, sold length, MüV classification codes), as published by R-Vill Plusz Kft.: https://r-vill.hu/letoltes/villany.pdf
- MEE Villamos Biztonsági Munkabizottság, memo 2024 October, q. 8 (attic: conduit of at least medium mechanical duty): https://www.mee.hu/files/files/ssd2/vb__mubi_2024_okt%C3%B3ber_2.pdf (quoted from `research/hu-cable-types`)

Secondary (HU wholesalers and catalogues, used for HU labels, sold lengths and stock):
- Elektro Profi Kft., *Árukatalógus 7. fejezet: Védőcsövek*, 2007 (MÜ III OD and wall; Isofix EL-F 320 N; bends, couplers, clamps): https://elektroprofi.hu/dynamic/Katalogusok/07__Vedocso.pdf
- vilszershop.hu, MÜ-I MÜ-II MÜ-III category (Dietzel VRM "MÜ II. >320N", Gewiss RK9 MÜ-II 2.5 m, MÜ-III 13,5 2.5 m/100 m, MÜ-I 36): https://vilszershop.hu/szerelestechnika-2406/vedocsovek-2529/mu-i-mu-ii-mu-iii-vedocsovek-2541 ; UPRM as "MÜ I. >750N": https://vilszershop.hu/dietzel-univolt-uprm-turbo-20-vsz-3111m-vedocso-tokozott-pvc-mu-i-750n-25c60c-084209
- Mixvill, MÜ-I/II/III category (Elettrocanali MŰ-II 3 m; PEP MŰ-III 23/29/36 in 50 m bundles): https://www.mixvill.hu/Mu-I-MU-II-MU-III-vedocsovek
- Schön-Vill, MÜ-II category (Budvill and Pipelife OD/ID, 3 m, 300 N; Courbi 750 N labelled MÜ II): https://www.schonvill.avasweb.eu/?kat=1016
- ÁrGép price comparison (shop figures for MÜ III that disagree by up to 1 mm): https://www.argep.hu/trend/MUEI/Mue-III.html

Not read: EN 61386-1 / -21 and EN 60423 themselves (paywalled); the villanylap.hu 2008 overview table (server error 508).
