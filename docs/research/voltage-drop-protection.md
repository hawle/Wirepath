# Research: Voltage drop and protection rules (HU)

Ticket: [#227](https://github.com/hawle/Wirepath/issues/227), map [#226](https://github.com/hawle/Wirepath/issues/226). Written 2026-12-08. Feeds the voltage drop check, the 30 mA RCD check, RCD grouping and the phase balance / main fuse check in the spec ("Circuits and board", "Rules and validation").

Question: which facts do the voltage drop check and the protection suggestion need, from primary sources (MSZ HD 60364 parts, IEC 60364, manufacturer data where the standard is silent)?

Source note: MSZ HD and IEC standards are paywalled. Where this note says "IEC text", the wording was read in the official IEC preview PDFs (iTeh mirror of the IEC webstore preview). Hungarian wording comes from the Hungarian Electrotechnical Association (MEE): minutes of its Electrical Safety committee (VB MuBi / ÉV MuBi), which quote MSZ HD 60364-4-41:2018 verbatim, and the MEE VET training material on MSZ 447:2019. Items marked `verify` were not confirmed in a primary source.

## Answer in short

| Topic | Finding |
| --- | --- |
| Voltage drop formula | `u = b · (ρ1 · L / S · cos φ + λ · L · sin φ) · I_B`, `Δu% = 100 · u / U0`. b = 2 for single-phase, b = 1 for balanced three-phase. ρ1 = 1.25 × ρ at 20 °C = 0.0225 Ω·mm²/m for copper. λ = 0.08 mΩ/m. L = the length of the wiring system. U0 = 230 V. (IEC 60364-5-52 Annex G, adopted as MSZ HD 60364-5-52) |
| Limits | Annex G Table G.52.1: 3% lighting, 5% other uses, for an installation supplied from the public LV network, measured from the origin of the installation. Informative annex, not mandatory. Over 100 m, +0.005%/m above 100 m, at most +0.5% (`verify` wording). |
| Upstream 1% | Not in Annex G. MSZ 447:2019 caps the service line + unmetered main lines at 2% (1% + 1%). Wirepath's "1% upstream" is our allowance for meter → board; keep it as a parameter (`verify`). |
| 30 mA RCD | Confirmed: MSZ HD 60364-4-41:2018 **411.3.3** (AC sockets ≤ 32 A for general use by ordinary persons, and outdoor mobile equipment ≤ 32 A) and **411.3.4** (AC final circuits supplying luminaires in single-household premises). Bathroom: every circuit serving the room, and circuits passing through zones 1/2 (IEC 60364-7-701:2019, 701.415.1.101). |
| Outdoor 100 mA | Hungary's national note to 415.1.1: circuits supplying outdoor installations may use 100 mA instead of 30 mA. But 411.3.3 still requires 30 mA for outdoor sockets / mobile equipment, and 411.3.4 for dwelling luminaires. An RCD is never the sole protective measure (415.1.2). |
| Circuits per RCD | No fixed number in the standard. The rule is leakage: the accumulated protective-conductor current downstream of an RCD < 0.3 × IΔn (9 mA for 30 mA), IEC 60364-5-53 531.2.3.2; and one RCD must not disconnect all final circuits (531.6). "6 per RCD" is practice (`verify`). |
| Type A vs AC | IEC: pick the type by the expected residual current waveform (531.2.3.3.1). AC is banned in DE and FI; no HU deviation found (`verify`). Default type A. |
| RCBO | IEC 60364-5-53 531.2.3.1 recommends individual RCDs (i.e. RCBOs) for single-phase final circuits in a multiphase installation. Widths vary: Schneider Acti9 iDPN N Vigi 1P+N = 36 mm (2 modules); 18 mm (1 module) RCBOs exist from other makers. |
| 3-phase balance | No HU rule prescribes an algorithm; MSZ 447 asks for even load distribution across phases. Largest-first greedy is fine (within 11/9 of optimal for 3 phases). Main fuse check: per-phase assessed current ≤ main fuse rating. |

## 1. Voltage drop (MSZ HD 60364-5-52 Annex G)

### 1.1 Formula

IEC 60364-5-52 Annex G (informative), "Voltage drop in consumers' installations", is adopted unchanged in Hungary as MSZ HD 60364-5-52 (via HD 60364-5-52:2011). The formula as reproduced in the European Commission's cable study (Lot 8 – Power Cables, Task 1 report, part on circuit-level losses), quoting IEC 60364-5-52:

```
u = b · ( ρ1 · L / S · cos φ + λ · L · sin φ ) · I_B
Δu [%] = 100 · u / U0
```

- `u`: voltage drop in volts.
- `b`: "the coefficient equal to 1 for three-phase circuits and equal to 2 for single-phase circuits". A three-phase circuit with a fully unbalanced neutral counts as single-phase ([IECCalc summary](https://ieccalc.com/standards/iec-60364-5-52/), `verify` against the standard).
- `ρ1`: "the resistivity of the conductor in normal service, taken equal to the resistivity at the temperature in normal service, i.e. 1.25 times the resistivity at 20 °C, or 0.0225 Ω·mm²/m for copper and 0.036 Ω·mm²/m for aluminium".
- `L`: "the straight length of the wiring systems in metres".
- `S`: cross-sectional area in mm².
- `cos φ`: power factor; "in the absence of precise details, cos φ is taken as equal to 0,8".
- `λ`: reactance per unit length, "taken to be 0,08 mΩ/m in the absence of other details".
- `I_B`: design current in amps.
- `U0`: line-to-neutral voltage (230 V in HU).

Sources: [EC Lot 8 Power Cables, Task 1 report (draft, 2nd version)](https://erp4cables.net/sites/erp4cables.net/files/attachments/ErP_Cables_Task1version2.pdf) (quotes the formula and definitions); [Schneider Electric, Electrical Installation Guide 2009, chapter G, §3.2, Fig. G27](http://www.geocities.ws/andrikuncoro/Electrical/EIG-G-sizing-protection-conductors.pdf) (same formula per km: single phase `ΔU = 2·I_B·(R cos φ + X sin φ)·L`, balanced 3-phase `ΔU = √3·I_B·(…)·L` on line voltage, `R = 22.5 Ω·mm²/km / S` for copper; "X is negligible for conductors of c.s.a. less than 50 mm²", default X = 0.08 Ω/km).

The Schneider √3 / Un form and the Annex G b = 1 / U0 form give the same percentage for a balanced three-phase circuit (√3·I·Z·L / 400 V = I·Z·L / 230 V).

Conductor temperature: Annex G does not ask for a temperature calculation; the 1.25 factor stands for "normal service" temperature (1.25 = 1 + 0.00393 × ~64 K, i.e. about 84 °C, so it is slightly conservative for 70 °C PVC cable).

Simplifications for houses:

- Reactance is negligible below 50 mm² (Schneider EIG, Fig. G27 note). All Wirepath final circuits are ≤ 10 mm², so `λ` can be 0.
- cos φ: Annex G's default is 0.8, but with λ = 0 that only reduces the drop. MSZ 447:2019 sizes dwelling loads with cos φ = 1 ([MEE VET, MSZ 447:2019 slides, p. 105](https://www.e-villamos.hu/letoltes/mee-vet-2019-msz447.pdf)). cos φ = 1 is the conservative choice.

### 1.2 Resistance per metre (copper)

| S (mm²) | Annex G ρ1 / S (mΩ/m) | IEC 60228 max R at 20 °C (mΩ/m) | IEC 60228 × 1.196 (≈ 70 °C) |
| --- | --- | --- | --- |
| 1.5 | 15.00 | 12.1 | 14.5 |
| 2.5 | 9.00 | 7.41 | 8.87 |
| 4 | 5.63 | 4.61 | 5.51 |
| 6 | 3.75 | 3.08 | 3.68 |
| 10 | 2.25 | 1.83 | 2.19 |

- IEC 60228 values (class 1 solid and class 2 stranded, plain copper, same maximum for these sizes): [Nexans, Classification of conductors according to IEC 60228 (Feb. 2021)](https://www.nexans.be/en/dam/jcr:efe5d9a2-f346-4047-87b4-99d1e319d768/IEC60228_ENG.pdf).
- 70 °C column: `R70 = R20 · (1 + 0.00393 · 50)`; α20 = 0.00393 K⁻¹ for annealed copper (IEC 60228 Annex; value also on [myCableEngineering](https://mycableengineering.com/conductor-resistance/), `verify`).
- The Annex G column is 1–3% higher than the 70 °C column. Use the Annex G column: it is what the standard prescribes and it is one number per size.

### 1.3 Limits (Table G.52.1)

| Type of installation | Lighting | Other uses |
| --- | --- | --- |
| A – supplied directly from a public LV distribution system | 3% | 5% |
| B – supplied from a private LV supply (own MV/LV substation) | 6% | 8% |

- "Voltage drop is defined as the voltage difference between the origin of an electrical installation and any load point"; Annex G "is informative so in fact not obligatory" (EC Lot 8 report, §1.2.1.1.9).
- Same values in the [Schneider EIG 2009, Fig. G25/G26](http://www.geocities.ws/andrikuncoro/Electrical/EIG-G-sizing-protection-conductors.pdf); limits "refer to normal steady-state operating conditions and do not apply at times of motor starting, simultaneous switching (by chance) of several loads".
- Over 100 m: the limits may be increased by 0.005% per metre beyond 100 m, at most +0.5% (IECCalc summary of Annex G; `verify`). Irrelevant for houses.
- Some Hungarian trade articles quote stricter 2% / 3% house values ([novill.hu](https://www.novill.hu/magazin-fooldal/567-vezetekek-terhelhetosege-meretezese)); that is practice, not the standard (`verify`).

### 1.4 The "1% upstream" assumption

Annex G measures from the **origin of the installation**. In Hungary the parts before the consumer board are covered by MSZ 447:2019 (connection to the public LV network):

- "A csatlakozóvezeték és a méretlen fővezetékek együttes feszültségesése … legfeljebb 2%-a lehet. … ebből legfeljebb 1% lehet a csatlakozóvezeték és legfeljebb 1% lehet valamennyi fővezeték együttes feszültségesése." (Service line + unmetered main lines together at most 2% of nominal voltage; of that at most 1% the service line and 1% all main lines.) ([MEE VET, MSZ 447:2019 slides, p. 16](https://www.e-villamos.hu/letoltes/mee-vet-2019-msz447.pdf))
- For apartment buildings, the connection equipment (összekötő berendezés) is summed section by section and must not exceed 1% (same, p. 108).

So the standard does not say "1% upstream of the board". Wirepath's 1% is our own allowance for the meter → board feeder (and whatever the origin really is), charged against the 3% / 5% budget. It is a sensible default; keep it a rule-set parameter with `verify`. Whether the 3% / 5% budget should be counted from the meter or from the connection point is not settled by any source found (`verify`).

### 1.5 Worked example

Socket circuit, 2.5 mm², routed length 30 m, assessed load 3000 W (I_B = 13.0 A), cos φ = 1, λ = 0:

`u = 2 · 0.009 Ω/m · 30 m · 13.0 A = 7.04 V` → 3.06%, + 1% upstream = 4.06% ≤ 5%. Pass.

The same circuit at the full B16 rating (16 A) reaches 5% at `L = 0.04 · 230 / (2 · 0.009 · 16) = 32 m`. A 1.5 mm² lighting circuit at 2 A (460 W) reaches 3% at `L = 0.02 · 230 / (2 · 0.015 · 2) = 77 m`. Voltage drop will bite mainly on long socket and dedicated appliance circuits.

## 2. RCDs (MSZ HD 60364-4-41:2018, -5-53, -7-701)

### 2.1 Clause numbers (the spec's `verify`)

Both clause numbers in the spec are right.

- **411.3.3**, IEC 60364-4-41:2005/AMD1:2017 (preview PDF, p. 6): "Further requirements for socket-outlets and for the supply of mobile equipment for use outdoors. Additional protection by means of a residual current protective device (RCD) with a rated residual operating current not exceeding 30 mA shall be provided for – a.c. socket-outlets with a rated current not exceeding 32 A that are liable to be used by ordinary persons and are intended for general use, and – a.c. mobile equipment for use outdoors with a rated current not exceeding 32 A." ([IEC 60364-4-41:2005/AMD1:2017 preview](https://cdn.standards.iteh.ai/samples/22593/faab23b5c332418984d5b3c627cbd1b0/IEC-60364-4-41-2005-AMD1-2017.pdf))
- The Hungarian text of MSZ HD 60364-4-41:2018 411.3.3 is quoted word for word by the MEE committee: "Legfeljebb 30 mA névleges kioldóáramú áram-védőkapcsolóval (RCD) kiegészítő védelmet kell biztosítani: a képzetlen személyek által használt és általános használatra szánt legfeljebb 32 A névleges áramú váltakozó áramú csatlakozóaljzatok, és a szabadtéri használatú, legfeljebb 32 A névleges áramú váltakozó áramú mobil fogyasztókészülékek esetében." ([MEE VB MuBi minutes, Dec 2022](https://meter.hu/publikacio/mubi/vb_mubi_2022_december.pdf); [MEE ÉV MuBi minutes, Dec 2020](https://meter.hu/publikacio/mubi/eve_munk_2020_december.pdf)). The 2018 edition replaced MSZ HD 60364-4-41:2007 and its A11:2017 (valid until 2020-07-07).
- The 2020 minutes add the reading: this does not mean one RCD per socket or per circuit, only that an RCD somewhere in the installation disconnects these circuits. Exceptions (sockets under supervision of skilled persons; a single socket dedicated to one particular appliance) appear as a NOTE in the 2007 edition and are cited as still usable in the 2022 minutes, with care.
- **411.3.4**, IEC AMD1:2017: "Additional requirements for circuits with luminaires in TN- and TT-systems. In premises designed to accommodate a single household, additional protection by a residual current protective device (RCD) with a rated residual operating current not exceeding 30 mA shall be provided for a.c. final circuits supplying luminaires." Hungarian wording ("Az egyedi háztartások váltakozó áramú világítási végáramköreit legfeljebb 30 mA névleges kioldóáramú áramvédőkapcsolót tartalmazó kiegészítő védelemmel kell ellátni") in the [MEE VET MSZ 447:2019 slides, p. 30 and p. 70](https://www.e-villamos.hu/letoltes/mee-vet-2019-msz447.pdf). Belgium has a deviation; Hungary is not listed in the AMD1 preview's national notes. The HU clause number 411.3.4 follows from the HD adopting the IEC numbering; the MEE text quotes the wording without the number (`verify` number only).
- **415.1.1 / 415.1.2**: 30 mA RCDs are recognised as additional protection; "Az ilyen eszközök használata nem fogadható el a védelem egyedüli módjaként" (not acceptable as the sole means of protection) (MEE VB MuBi, Dec 2022, quoting the 2018 standard).

So under the 2018 rules, in a single-household dwelling every socket circuit ≤ 32 A and every lighting circuit needs 30 mA. The spec's default "every final circuit under 30 mA" covers that; the validator's "where the standard requires" set is: sockets ≤ 32 A, luminaire circuits, all bathroom circuits, outdoor sockets / mobile equipment. Hardwired dedicated appliances outside the bathroom (oven, hob, boiler) are not required by 4-41, only recommended by our default.

### 2.2 Bathroom

IEC 60364-7-701:2019, 701.415.1.101: "Except for circuits with protective measures 'SELV or PELV' or 'protection by electrical separation', additional protection by the use of one or more RCDs having a rated residual operating current not exceeding 30 mA shall be provided for: – circuits serving the location containing a bath tub and/or a shower; – circuits passing through zone 1 and/or zone 2 not serving this location." ([IEC 60364-7-701:2019 preview](https://cdn.standards.iteh.ai/samples/23637/b686a82d669541109302676be8ecd23b/IEC-60364-7-701-2019.pdf)). The current HU edition of MSZ HD 60364-7-701 (HD 60364-7-701:2024 exists) and whether it keeps this clause number: `verify`.

Note for the checker: "circuits passing through zones 1/2" means a lighting circuit for the hallway routed through the bathroom wall zone also needs 30 mA. With the "every circuit under 30 mA" default this is already met.

### 2.3 Outdoor 100 mA

MEE VET (MSZ 447:2019 slides, p. 71): "Magyarország az e szabvány nemzetközi forrásszabványában, az IEC 60364-4-41:2005 szabvány 415.1.1. szakaszának megjegyzésében rögzítette, hogy hazánkban a szabadtéri berendezéseket tápláló áramkörökben a 30 mA helyett a 100 mA névleges érzékenységű áram-védőkapcsoló alkalmazása is megengedett. Az ilyen eszközök alkalmazása azonban nem fogadható el a védelem egyedüli módjaként." (Hungary recorded in a note to IEC 60364-4-41:2005 415.1.1 that circuits supplying outdoor installations may use 100 mA instead of 30 mA; such devices are not acceptable as the sole protective measure.) The IEC note itself was not seen (the preview shows other notes only), so `verify` its exact wording.

How it fits with 411.3.3 / 411.3.4: outdoor sockets and outdoor mobile equipment ≤ 32 A still need 30 mA (411.3.3, bullet 2), and dwelling luminaire circuits need 30 mA (411.3.4). The 100 mA allowance is therefore only usable for fixed outdoor equipment that is not a socket or a dwelling luminaire circuit (e.g. a gate motor, a pump). Whether outdoor lights on a house count as "a.c. final circuits supplying luminaires in premises designed to accommodate a single household" is not stated (`verify`; treat them as yes).

### 2.4 Circuits per RCD

- No circuit count in the standard. IEC 60364-5-53:2019/AMD1:2020, 531.2.3.2 Unwanted tripping: "subdivision of electrical circuits with individual associated RCDs so that the accumulated protective conductor currents and/or leakage currents likely to occur during normal operation downstream of an RCD is less than 0,3 times the value of the rated residual operating current (IΔn) of the RCD" (i.e. < 9 mA for a 30 mA RCD). ([IEC 60364-5-53:2019/AMD1:2020 preview](https://cdn.standards.iteh.ai/samples/23558/d63598af90cf412a9fc620ef55d4219c/IEC-60364-5-53-2019-AMD1-2020.pdf))
- 531.6: when a ≤ 30 mA RCD at the origin of final circuits provides both fault and additional protection, "not all final circuits supplied by a common distribution circuit shall be disconnected by this RCD"; "correct assignment of the final circuits to the common RCD will contribute to continuity of the supply". So at least two RCDs (or RCBOs) per board.
- "At most 6 circuits per RCD" is common practice, not a source-backed rule (`verify`). Keep it as the parameter; a leakage-based limit would need per-device leakage data we do not have.
- The spec's "lighting and sockets of the same room type on different RCDs" matches the 531.6 note's intent (continuity of supply).

### 2.5 Type A vs AC

- 531.2.3.3.1: "The type of RCD shall be selected according to the waveform of the expected AC and DC components of the residual current to be interrupted." 531.2.3.3.2: an RCD upstream of a type A, F or B RCD must meet the downstream type's requirements or be coordinated per the manufacturer. National notes: "In Germany, Type AC RCDs are not permitted", same for Finland (IEC 60364-5-53 AMD1:2020 preview, Annex F). No Hungarian deviation in the preview (`verify`).
- Practice: type A is the default in Hungarian shops' guidance; type F for inverter appliances, type B (or A + 6 mA DC detection) for EV chargers ([elektroshopdebrecen.hu](https://www.elektroshopdebrecen.hu/spg/983918,3884101/FI-rele-arak-es-tipusok-2026-ban-melyik-vedi-jol-a), shop page, `verify`).
- Default: type A, 30 mA, for everything. EV and heat-pump circuits are out of v1 scope; flag them later.

### 2.6 RCBO vs RCD + MCB

- 531.2.3.1: "For a multiphase supplied installation, where there is subdivision into single phase final circuits, protection by individual RCDs is recommended." That is the only standard text found that prefers per-circuit RCDs; it is a recommendation (IEC 60364-5-53:2019/AMD1:2020 preview).
- MSZ 447 / MEE VET p. 72: in a dwelling's metered board, overcurrent protection is by an MCB per circuit next to the RCD(s), "de természetesen áram-védőkapcsolóval egybeépített kismegszakító is alkalmazható" (an MCB combined with an RCD, i.e. an RCBO, may of course be used). RCDs only on the metered side; never in a TN-C section.
- No source found that requires RCBOs for dedicated appliances, outdoor or wet rooms. Common practice puts RCBOs on circuits whose nuisance trip would be costly (freezer, boiler, outdoor, bathroom heater) (`verify`, practice).
- Module width depends on the product, so the BOM should only count devices:
  - Schneider Acti9 iDPN N Vigi 1P+N RCBO: width 36 mm, "9 mm pitches 4" = 2 modules ([Schneider datasheet A9D56616](https://assets.euautomation.com/uploads/parts/datasheet/11/a9d56616.pdf)). Relevant because the board is rebuilt in Schneider eDesign.
  - 1-module (18 mm) 1P+N RCBOs exist, e.g. ABB DSE201 (distributor listing, [mmem.com.au](https://mm.mmem.com.au/abbdse201mc20a30), `verify`).

## 3. Three-phase supply

### 3.1 Phase balancing

- No Hungarian standard prescribes how to assign final circuits to phases inside a dwelling. MSZ 447:2009 (MEE VET commentary): "Egyfázisú fogyasztásmérők bekötésekor a fázisok közötti egyenletes terhelések elosztásra figyelemmel kell lenni" (spread loads evenly across phases); sizing for voltage drop and heating "mindig a fázisok közötti kiegyenlített (optimalizált) terheléselosztás mellett kell elvégezni" ([MEE VET, MSZ 447:2009 chapter](https://www.meevet.hu/kcfinder/upload/files/MEE-VET-53-182.pdf)). MSZ 447:2019: size for voltage drop on the most loaded phase, and in the unbalanced case add the neutral drop (MEE VET 2019 slides, p. 105).
- Largest-first greedy (sort circuits by assessed load descending, put each on the currently lightest phase, tie-break by phase order L1, L2, L3 and circuit id) is the LPT rule. Its worst case is within `4/3 − 1/(3m)` of the optimal maximum load, i.e. 11/9 ≈ 1.22 for m = 3 (R. L. Graham, "Bounds on multiprocessing timing anomalies", SIAM J. Appl. Math. 17(2), 1969). With a dozen or so circuits of mixed size it is usually optimal or very close. Fine for v1.
- Three-phase devices (5-core) add P/3 to each phase and are placed first.
- 531.2.3.1 recommends individual RCDs (RCBOs) for single-phase circuits in a three-phase installation; with RCD groups, a 4-pole RCD can feed single-phase circuits on all three phases.

### 3.2 Main fuse check

- The main fuse is the DSO-sealed overcurrent device in the metering point; its rating defines the contracted connection capacity ("névleges csatlakozási teljesítmény", 273/2007 Korm. rendelet, as quoted in MEE VET 2019 slides, p. 12).
- MSZ 447:2019's design capacity for one dwelling: 3 × 20 A (13.8 kW) three-phase, 1 × 32 A (7.36 kW) single-phase (MEE VET 2019 slides, p. 15). This is for sizing the supply lines, not a limit on the user's fuse.
- Check: for each phase, `Σ assessed current on that phase ≤ main fuse rating`. Common HU ratings are 1 × 16/20/25/32 A and 3 × 16/20/25/32 A (`verify`, DSO tariff tables not checked); the user enters the rating as a project setting, so no table is needed.

## What this means for Wirepath

**Voltage drop check (per circuit)**

```
I_B   = assessed circuit load / 230 V          (3-phase circuit: per-phase current)
r(S)  = 0.0225 / S   Ω/m                        (Annex G ρ1, copper)
L     = routed cable length board → farthest device on the circuit, along the cable path, plus board-end slack; no waste factor
Δu%   = 100 · b · r(S) · L · I_B / 230         (b = 2 single-phase, b = 1 three-phase; cos φ = 1, λ = 0)
fail if Δu% + upstream% > limit
```

Treating the whole route as carrying I_B to the farthest device is conservative (real loads are spread along the chain); good enough for a warning.

| S (mm²) | r (mΩ/m) |
| --- | --- |
| 1.5 | 15.0 |
| 2.5 | 9.0 |
| 4 | 5.63 |
| 6 | 3.75 |
| 10 | 2.25 |

| Parameter | Default | Source |
| --- | --- | --- |
| Limit, lighting | 3% | Annex G, Table G.52.1 (informative) |
| Limit, other | 5% | Annex G, Table G.52.1 |
| Upstream allowance | 1% | Wirepath assumption, `verify` |
| cos φ | 1 | MSZ 447:2019 practice for dwellings; conservative with λ = 0 |
| Suggested fix | next size up: 1.5 → 2.5 → 4 → 6 → 10 | |

Source reference for the rule: "MSZ HD 60364-5-52:2011 Annex G (informative)".

**30 mA RCD check** (`verify` = false for the first three; the clause numbers are confirmed)

| Circuit | Requirement | Reference |
| --- | --- | --- |
| Socket circuit, sockets ≤ 32 A | 30 mA | MSZ HD 60364-4-41:2018 411.3.3 |
| Lighting circuit (any room, incl. outdoor lights) | 30 mA | MSZ HD 60364-4-41:2018 411.3.4 |
| Any circuit serving a bathroom, or passing through bathroom zones 1/2 | 30 mA | MSZ HD 60364-7-701, 701.415.1.101 (`verify` HU edition) |
| Outdoor fixed equipment that is not a socket or luminaire | 100 mA allowed | HU note to 415.1.1 (`verify` wording) |
| Other hardwired appliances | not required; default still 30 mA | — |

**RCD grouping and devices**

- Default RCD: 2P (1-phase supply) or 4P (3-phase supply), 40 A, 30 mA, type A.
- At most 6 circuits per RCD (parameter, practice, `verify`); at least 2 RCDs per board (531.6). Keep the "lighting and sockets of one room type on different RCDs" rule.
- RCBO by default for: dedicated appliance circuits that should not be tripped by others (freezer/fridge, boiler, heating), and outdoor circuits. Practice, `verify`; user can change.
- On a 3-phase supply, RCBO per single-phase circuit is the IEC recommendation (531.2.3.1); offer it as a project-level toggle rather than forcing it, since it raises cost.
- BOM counts devices only. Note in code: RCBO width is product-specific (Schneider iDPN N Vigi = 2 modules; 1-module models exist), so DIN layout sizing should use a per-device width parameter, default 2 modules for an RCBO.

**Phase balance and main fuse**

- Place 3-phase devices first (P/3 per phase), then largest-first greedy for single-phase circuits onto the lightest phase; deterministic tie-break L1 < L2 < L3, then circuit id. Pinned phases stay put.
- Warn when any phase's assessed current > main fuse rating ("Phase L2: 27 A on a 3 × 25 A main fuse"). Suggested fix: move the smallest circuit that fixes it to the lightest phase.
- Optional balance warning when (max − min) / max of phase currents > a parameter (e.g. 30%); no source gives a number (`verify`).

## Not confirmed (`verify`)

- Annex G text itself (read via the EC report's quote and Schneider's guide, not the standard): the 100 m supplement, the "unbalanced neutral = single-phase" remark.
- Whether 3% / 5% count from the meter or from the connection point; the 1% upstream allowance.
- 411.3.4 clause number in the Hungarian edition (wording confirmed, number from IEC).
- Wording of the Hungarian 100 mA outdoor note (seen only via MEE VET).
- MSZ HD 60364-7-701 current HU edition and clause number.
- No HU ban on type AC RCDs.
- "6 circuits per RCD", RCBO-for-dedicated-circuits practice, common main fuse sizes.
