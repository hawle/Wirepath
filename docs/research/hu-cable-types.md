# Research: Hungarian installation cable types

Ticket: [#237](https://github.com/hawle/Wirepath/issues/237), map [#226](https://github.com/hawle/Wirepath/issues/226). Written 2026-12-08. Feeds #238. Context: [#228](https://github.com/hawle/Wirepath/issues/228) assumed sheathed multi-core NYM-J cables.

Question: which cable and wire types does a Hungarian house installation actually buy, under their HU names, and how do they map to the cables Wirepath routes? Where may each be laid, what sizes and diameters exist, which core colours, how are they sold?

Anything not confirmed by a primary source is marked `verify`.

## Answer in short

- The cable a Hungarian house is wired with is **MBCu**, the trade name for a grey, PVC-sheathed, solid-copper multi-core cable, 300/500 V. Today it is sold as **NYM-J** (German, VDE 0250-204) or **AT-N05VV-U / YM-J** (Austrian, ÖVE/ÖNORM E 8242). Prysmian MKM (formerly Magyar Kábel Művek) makes both in Hungary. Wirepath's NYM-J assumption holds; "MBCu" is the name to show the user next to it.
- Single cores (**MCu** = H07V-U solid, **MKH** = H07V-K flexible) must always be in conduit, ducting or trunking (MSZ HD 60364-5-52, 521.10.1). Only a PE conductor is exempt.
- In the **attic**, the Hungarian fire-safety guidance (TvMI 11.3 Annex "O") says cables should only *pass through*, with no joints and no current-using equipment. The MEE safety committee reads this as: if you must install in the attic, the wiring must be fixed and mechanically protected, in conduit (at least medium duty) or on cable tray. Joints may go there only in IP54 (or better) heat-resistant boxes, designed to loft-conversion rules. So for Wirepath: attic cable runs need conduit or tray, and a Room junction box in the attic needs a warning.
- Prysmian's HU catalogue gives NYM-J outer diameters of 8.5 (3×1.5), 9.2 (4×1.5), 9.9 (5×1.5), 11.6 (7×1.5), 9.7 (3×2.5) and 11.4 mm (5×2.5). LAPP's figures agree within 0.1 mm. The current defaults (9 to 12 mm) are 0.4 to 0.6 mm too large.
- Core colours (HD 308 S2): 3-core is green-yellow, blue, brown. **4-core is green-yellow, brown, black, grey, with no blue.** 5-core is green-yellow, blue, brown, black, grey. 7-core and up is green-yellow plus numbered black cores. A 4×1.5 switch cable that carries N therefore has no blue core for the N (`verify` what HU practice does; see section 4).
- Sold in 100 m rings for the house sizes (1000 m drums for large sizes). Wholesalers also cut to the metre from drums.

## 1. Designations

The old Hungarian names come from the MSZ standards Magyar Kábel Művek made them to. They have been replaced by German (VDE), Austrian (ÖVE) or harmonised (H…) designations, but the trade and the shops still use them.

| HU name | Current designation(s) | Construction | Typical use in a house | Cores × mm² (Prysmian HU) | Outer Ø, common sizes | How sold |
|---|---|---|---|---|---|---|
| **MBCu** ("M műanyag, B burkolt, Cu réz") | **NYM-J** (VDE 0250-204); **AT-N05VV-U = YM-J** (ÖVE/ÖNORM E 8242). Not harmonised; the "N" in N05 marks a national type. `-J` has a green-yellow core, `-O` does not | Solid copper (class 1, "RE") up to 10 mm²; PVC core insulation, PVC filler, grey PVC sheath; 300/500 V | **The** house cable: under or on plaster, in masonry and concrete, in conduit, in the attic (in conduit or on tray, see section 2) | NYM: 3×1.5–6, 4×1.5–10, 5×1.5–10, 7×1.5–2.5 (row labels inferred, see note A); govill/NYM-J sheet also lists 8×, 10×, 12×, 16× | NYM-J: 3×1.5 **8.5**, 3×2.5 **9.7**, 4×1.5 **9.2**, 5×1.5 **9.9**, 5×2.5 **11.4**, 7×1.5 **11.6** mm. YM-J is thinner: 3×1.5 7.8, 3×2.5 8.9, 5×1.5 9.2, 5×2.5 10.8, 7×1.5 10.1 mm | 100 m rings for 3×1.5–6, 4×1.5–4, 5×1.5–2.5; 1000 m drums for larger and for 7-core (Prysmian, "Szállítási hossz"). Shops sell rings or cut by the metre from drums |
| **MCu** | **H07V-U** (solid, class 1); **H07V-R** (stranded rigid, class 2) — both MSZ EN 50525-2-31 | Single core, no sheath, PVC, 450/750 V | Single wires pulled into conduit; board wiring | 1×1.5, 2.5, 4, 6, 10 (Prysmian HU) | 1.5: **2.8**, 2.5: **3.4**, 4: 3.9, 6: 4.4, 10: 5.6 mm | 100 m or 200 m rings (10 mm²: 100/500 m) |
| **MKH** | **H07V-K** (MSZ EN 50525-2-31) | Single core, no sheath, flexible (class 5), PVC, 450/750 V | Board wiring, flexible links in conduit or on tray | 1×1.5 … 240 | 1.5: **3.0**, 2.5: **3.6**, 4: 4.1, 6: 4.7 mm | 100 m rings up to 4 mm²; 6–10 mm² 100/500 m; larger 500/1000 m |
| **MT** (older trade name **MTK**) | **H05VV-F** (MSZ EN 50525-2-11) | Sheathed flexible cord, class 5 copper, PVC, 300/500 V; white, black, grey sheath | Appliance leads (washing machine, fridge), not fixed wiring | 2×, 3×, 4×, 5× 0.75–4 (inferred, see note A) | 3G1.5 **8.1**, 3G2.5 9.8, 5G1.5 10 mm (inferred) | 100 m or 500 m |
| — | **NYY-J / NYY-O** (VDE 0276-603), 0.6/1 kV | Solid/stranded copper, PVC, black PVC sheath | Underground and outdoor runs (garden, outbuilding, gate) | 1×, 3×, 4×, 5× | not collected (`verify` if Wirepath needs outdoor runs) | drums |
| — | **CYKY** 450/750 V (ČSN 34 74 11); **1-CYKY** 0.6/1 kV | Solid copper, PVC, black PVC sheath | Czech equivalent of NYM / NYY, sold in HU; same role | 2×–7×, 1.5 up | size column missing in the catalogue (`verify`) | 100, 500, 1000 m |
| **MM** ("falba helyezhető") | — | PVC-insulated wire for embedding in the wall | Obsolete (old houses) | — | — | not sold (`verify`) |
| MM-lapos, MBCu-F | — | No primary source found; "MM-lapos" is probably the old flat in-plaster cable (the German NYIF type). "MBCu-F" was not found anywhere | Old installations only | — | — | `verify` (likely not sold) |

**Note A — Prysmian's tables lack the size column.** In the 2019 Prysmian HU catalogue the "keresztmetszet" column of the NYM, AT-N05VV-U, CYKY and H05VV-F tables did not print. Only diameter, weight, resistance and sold length are shown. The cross-section of each row follows from the conductor resistance (EN 60228 class 1: 12.1 Ω/km = 1.5 mm², 7.41 = 2.5, 4.61 = 4, 3.08 = 6, 1.83 = 10). The core count follows from the order of the groups (3, 4, 5, 7 cores). Three checks confirm this reading:
- Prysmian's own shop listings give AT-N05VV-U 3G2.5 = 8.9 mm and 5G1.5 = 9.2 mm. Those are the second row of group 1 and the first row of group 3.
- Prysmian CZ's NYM-J sheet gives 3×1.5 8.33, 3×2.5 9.54, 5×1.5 10.09 and 5×2.5 11.34 mm.
- LAPP's NYM-J gives 8.4, 9.6, 9.2, 9.9, 11.5 and 11.6 mm.

The H07V-U and H07V-K tables are unambiguous: one core per row, and the resistance identifies each size.

**Note B — diameters vary by maker by about ±0.5 mm.** One HU wholesaler sheet (govill, NYM-J, maker not named) gives 3×1.5 8.2, 3×2.5 9.4, 4×1.5 8.8, 5×1.5 9.5, 5×2.5 11, 7×1.5 10.5 mm. Some shops list 10.5 mm for 3×1.5, a figure that matches no datasheet. Conduit fill should use the larger datasheet value.

## 2. Where each may be laid

| Type | Rule | Source |
|---|---|---|
| NYM-J / MBCu | "Ipari jellegű és lakóépületek villanyszereléséhez, száraz, nyirkos és nedves helyiségekben falra szerelten, vakolat alá, a falazatba vagy betonba ágyazottan (kivéve a rezgetéssel, vibrációs illetve csömöszöléses eljárással tömörített betonozás esetén); kültéren is alkalmazható, de csak a közvetlen napsugárzástól védetten." In short: on or under plaster, in masonry or concrete (not vibrated concrete), dry, damp or wet rooms, outdoors only out of direct sunlight. | NYM-O/NYM-J datasheet (govill) and wholesaler type list (elektrikstore); LAPP NYM-J says the same in English |
| NYM-J in soil | Not for direct burial. Outdoors or in the ground only pulled into conduit. Underground runs use NYY-J. | kabelkereskedo.hu (wholesaler; `verify` against MSZ 13207) |
| H07V-U / H07V-K (single cores) | "Insulated conductors (non-sheathed) for fixed wiring shall be enclosed in conduit, cable ducting system or cable trunking system. This requirement does not apply to a protective conductor complying with IEC 60364-5-54." The HD text adds: conduit to EN 61386, ducting and trunking to EN 50085. The HU type list says the same: "Száraz helyiségekben felületre szerelt, vagy beágyazott védőcsövekben, rögzítetten, mechanikailag védett helyen, készülékekben, kapcsolószekrényekben, világítótestekben." | IEC 60364-5-52 ed. 3.0/3.1 §521.10.1; HD 60364-5-52:2011/A12:2022; MEE VBMuBi memo quoting MSZ HD 60364-5-52:2011 §521.10 |
| H05VV-F (MT) | For appliance leads: "Lakáshelyiségekben, konyhákban, hivatalokban; háztartási készülékekhez … (pl. mosógépekhez, hűtőgépekhez)". Not for outdoor use. Prysmian also allows fixed laying in trunking or conduit. | elektrikstore type list; Prysmian HU catalogue p. 20 |
| Any cable, fire | "Azokat a kábeleket, amelyek nem teljesítik legalább az EN 60332-1-2 vagy az Eca követelményeket, csak rövid hosszúságban, csak a fogyasztókészülékek csatlakoztatására szabad használni, és semmiképp nem léphetnek át egy tűzszakaszból egy másikba." MSZ 13207: an Fca cable may not be built into a building. All the Prysmian types above are Eca. | MSZ HD 60364-5-52:2023 and MSZ 13207, as quoted in OBO's MEE talk (2023/24) |
| **Attic (padlástér)** | TvMI 11.3:2022 Annex "O": "A padlástérben elektromos vezetékek kizárólag kötések és fogyasztók közbeiktatása nélkül vezethetők át (ilyen szempontból már egy világítótest is fogyasztónak minősülhet…)". Cables may only pass through, with no joints and no current-using equipment; even a light fitting can count as equipment. The MEE committee notes that the TvMI annexes are recommendations, while OTSZ and the TvMI main text are binding. Its answer: "Ha elkerülhetetlen a padlástérben a villamos hálózat (egy részének) telepítése, akkor az rögzített legyen és mechanikailag védett legyen. Szerelés védőcsővel (ami legalább közepes mechanikai igénybevételnek megfelel), kábeltálcán történjen." Joints in IP54 or better heat-resistant boxes, IP54 accessories and luminaires, designed to loft-conversion rules. | MEE Villamos Biztonsági Munkabizottság memo, 2024 October, question 8 |

So, the two questions in the ticket:
- **May a sheathed cable lie in the attic without conduit?** Not by the HU guidance. It must be fixed and mechanically protected, in conduit (at least medium duty) or on cable tray. The standard itself has no explicit attic clause; it comes from fire guidance (TvMI, a recommendation) and from the committee's reading of §521.10 and §522 (mechanical stress). Many installers do lay NYM-J loose on the ceiling (`verify`: no source; forum opinion only).
- **Must single cores always be in conduit?** Yes. Non-sheathed conductors in fixed wiring always go in conduit, ducting or trunking. The only exception is a PE conductor.

## 3. Sizes worth stocking for a house

From the #228 roles: lights 1.5 mm², sockets and 3-phase 2.5 mm², with a few heavier feeds (cooker, heat pump, EV) at 4–6 mm² (`verify` per load; the cross-section rule is out of scope here). Prysmian's 100 m ring sizes cover them all: 3×1.5, 3×2.5, 3×4, 3×6, 4×1.5, 4×2.5, 4×4, 5×1.5, 5×2.5. 7×1.5 comes on 1000 m drums from Prysmian, but shops cut it by the metre.

## 4. Core colours

HD 308 S2:2001 (adopted as MSZ HD 308 S2), Table 1, cables with a green-yellow core:

| Cores | Protective | Live |
|---|---|---|
| 3 | green-yellow | blue, brown |
| 4 | green-yellow | brown, black, grey (no blue) |
| 4a ("for certain applications only") | green-yellow | blue, brown, black |
| 5 | green-yellow | blue, brown, black, grey |
| 6 and more | green-yellow | black with printed numbers (LAPP NYM-J: "black with white numbers"); outside HD 308's tables |

Single cores (§3.2): "the bi-colour combination green-and-yellow for the protective conductor; the colour blue for the neutral conductor. It is recommended that, for the phase conductors, the colours brown, or black or grey are used." H07V-U and H07V-K are sold in black, blue, brown, grey, orange, pink, red, turquoise, violet, white, green, yellow and green-yellow (Prysmian HU).

IEC 60445:2021 §6.2.2: where a neutral is present, it shall be blue, and blue shall not identify any other conductor where confusion is possible. Where there is no neutral in the wiring system, blue may be used for anything except PE.

Consequence for #228 (`verify`): a 1-gang switch cable with neutral-at-switch (L, Ls, N, PE) is a 4-core cable. Standard 4-core NYM-J has no blue core, and 7-core has none either, so the N has to be marked on a brown, black or grey core. Several HU shop listings describe MBCu 4×1.5 as "barna, fekete, kék, zöld/sárga", which would be the 4a variant. No manufacturer datasheet confirms this, and it should be checked on a real ring or with Prysmian before deciding. If 4-core has no blue, the safer default for a switch cable that carries N is 5×1.5 (one spare core) rather than 4×1.5.

## 5. How they are sold

- Prysmian HU sold lengths: NYM 100 m (3×1.5–6, 4×1.5–4, 5×1.5–2.5), otherwise 1000 m. AT-N05VV-U the same. H07V-U 100 or 200 m. H07V-K 100 m in the small sizes. H05VV-F 100 or 500 m. CYKY 100, 500, 1000 m.
- Shops sell 100 m rings ("tekercs", minimum 100 m for the ring item) and cut lengths by the metre ("fm", from drums; e.g. vilszershop Prysmian YM-J 5G1.5 drum, sold per fm). The ring is the cheaper unit; leftover cut ends are sold as "véghossz".
- For the BOM, round each cable type's total length up to whole 100 m rings, and also show the exact metres so the user can buy cut lengths. Whether to add a waste margin (e.g. 10%) is a BOM decision (`verify`; no source sets one).

## 6. What this means for Wirepath

1. **Keep NYM-J as the catalog's cable family**, and show the HU trade name with it: e.g. `name: "MBCu (NYM-J) 3×1.5"`. Stay with NYM-J dimensions rather than the thinner Austrian YM-J, so conduit fill errs on the safe side.
2. **Replace the default diameters** with Prysmian HU NYM values (LAPP agrees within 0.1 mm), and add the 2.5 and 4 mm² sizes that come on 100 m rings:

   | id | cores | mm² | outerDiameterMm (was) |
   |---|---|---|---|
   | nym-j-3x1.5 | 3 | 1.5 | **8.5** (9) |
   | nym-j-4x1.5 | 4 | 1.5 | **9.2** (10) |
   | nym-j-5x1.5 | 5 | 1.5 | **9.9** (10.5) |
   | nym-j-7x1.5 | 7 | 1.5 | **11.6** (12) |
   | nym-j-3x2.5 | 3 | 2.5 | **9.7** (10) |
   | nym-j-4x2.5 | 4 | 2.5 | **10.5** (new) |
   | nym-j-5x2.5 | 5 | 2.5 | **11.4** (12) |
   | nym-j-7x2.5 | 7 | 2.5 | **13.9** (new; overflow cables at 2.5) |
   | nym-j-3x4 | 3 | 4 | **11.8** (new; heavy Direct connections) |
   | nym-j-5x4 | 5 | 4 | **14.3** (new) |

3. **Add a sold length to CableType** (`soldLengthM: 100`, 1000 for 7-core) so the BOM can round to rings. Also show cut metres.
4. **Attic rule**: an attic run of NYM-J needs mechanical protection. Either (a) every attic cable segment is in conduit, so conduit sizing already applies, or (b) add a "cable tray" option per Trunk area. In both cases add a Warning "Junction in the attic" for a Room junction box placed in the attic (TvMI: no joints there; if unavoidable, IP54 box). Recommended: (a), conduit by default, plus the warning.
5. **Single cores are out of scope for routing.** Wirepath routes sheathed cables only. If single cores in conduit are ever modelled (H07V-U, 2.8 / 3.4 mm), they must never leave a conduit (§521.10.1). The BOM may list H07V-K for board wiring later.
6. **Switch cable with N**: decide between 4×1.5 (N on a re-marked core) and 5×1.5 (blue N + spare). Recommended pending `verify`: 5×1.5 when neutral-at-switch is on. That changes the #228 table: 1-gang one-way becomes 5×1.5 and Impulse relay pushbutton 5×1.5.
7. **Outdoor / underground** (garden, outbuilding): NYY-J, out of scope for now. Record as a later catalog addition.
8. **Fire class**: every default type is Eca (EN 60332-1-2), which is the minimum for fixed wiring. No rule needed beyond keeping non-Eca types out of the catalog.

## Sources

Primary (manufacturer, standard, standards-body committee):
- Prysmian Group Hungary (Prysmian MKM Magyar Kábel Művek Kft.), *Termékkatalógus 2019*, pp. 10–29 (CYKY, AT-N05VV-U, NYM, H05VV-F, H07V-K, H07V-U): https://hu.prysmian.com/sites/default/files/termekkatalogus_web.pdf
- Prysmian CZ, NYM-J 300/500 V datasheet (2021-02-04): https://cz.prysmian.com/sites/default/files/atoms/files/PdfDataSheet%20-%20EN_NYM-J.pdf
- LAPP, NYM-J online catalogue: https://products.lappgroup.com/online-catalogue/power-and-control-cables/building-installation/vde-standard-cables/nym-j.html
- HD 308 S2:2001, *Identification of cores in cables and flexible cords* (copy): https://eclass.hmu.gr/modules/document/file.php/TH155/HD%20308%20S2-2001.pdf
- LAPP T9, VDE 0293-308 / HD 308 S2 core ID: https://imager.lapp.com/e/lapp/cy37ARiqM_0KKX0I8Pbcqg~~/T9_Core_ID_code_as_per_VDE_colour_code_int.pdf
- IEC 60364-5-52 ed. 3.1 preview, §521.10.1: https://cdn.standards.iteh.ai/samples/15924/1cb8366945334a5382b74a4b56732b77/IEC-60364-5-52-2009.pdf ; HD 60364-5-52:2011/A12:2022 abstract: https://standards.iteh.ai/catalog/standards/clc/e0622225-204d-4162-959d-00c749669e2e/hd-60364-5-52-2011-a12-2022
- IEC 60445:2021 preview, §6.2.2: https://cdn.standards.iteh.ai/samples/104151/245002a9257645fdbc639f87ad465f14/IEC-60445-2021.pdf
- MEE Villamos Biztonsági Munkabizottság, memo 2024 October (q. 8, attic; TvMI 7.6 and 11.3 "O"): https://www.mee.hu/files/files/ssd2/vb__mubi_2024_okt%C3%B3ber_2.pdf
- Kruppa A. (OBO), *Kábel- és vezetékrendszerek tűzvédelme*, MEE talk (quotes MSZ HD 60364-5-52:2023 and MSZ 13207): https://www.mee.hu/files/files/ssd2/obo_mee_is_23_24_v1.pdf

Secondary (HU wholesalers, used for trade names and selling units):
- govill.hu NYM-J / NYM-O sheet (maker not named): https://www.govill.hu/files/NYM-J.pdf
- elektrikstore.hu, *Kábeltípusok (javasolt) felhasználás szerint* (MBCU, MT, MCU, MKH mapping): https://elektrikstore.hu/shop_ordered/43788/pic/Kabeltipusok_javasolt_felh_szerint.pdf
- kabelkereskedo.hu, MBCu and YM-J pages (name origin, M/B/Cu): https://www.kabelkereskedo.hu/oldal/mbcu , https://www.kabelkereskedo.hu/oldal/ym-j
- vilszershop.hu Prysmian AT-N05VV-U 3G2.5 ring and 5G1.5 drum listings (diameters, per-fm sale): https://vilszershop.hu/at-n05vv-u-3g-25-mm2-re-ring-ym-j-mbcu-3x25-tomor-rezvezetoju-pvc-tomlovezetek-belteri-szurke-20209854 , https://vilszershop.hu/at-n05vv-u-5g-15-mm2-re-drum-ym-j-mbcu-5x15-tomor-rezvezetoju-pvc-tomlovezetek-belteri-szurke-20209878
- bonuszvill.hu, *Vezetékek és kábelek jelölése* (MT/MTK, MM): https://bonuszvill.hu/vezetekek-es-kabelek-jelolese/
