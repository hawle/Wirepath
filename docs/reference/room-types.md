# Reference: room types, labels and suggested names

The room type ID is stored in the JSON and never changes. Labels come from the translation files (v1 ships EN only; HU is designed now).

**Suggested name** = the label; a number is added only when the type repeats ("Bedroom 1", "Bedroom 2"). Exception (HU): the first `hallway` is "Előszoba", further ones are "Közlekedő", "Közlekedő 2", … The user can rename any room; grouping uses the ID, never the name.

| ID | EN label | HU label | Min. IP |
|---|---|---|---|
| `kitchen` | Kitchen | Konyha | IP20 |
| `dining` | Dining room | Étkező | IP20 |
| `living` | Living room | Nappali | IP20 |
| `bedroom` | Bedroom | Hálószoba | IP20 |
| `bathroom` | Bathroom | Fürdőszoba | IP44 |
| `wc` | WC | WC | IP20 |
| `hallway` | Hallway | Előszoba / Közlekedő | IP20 |
| `stairs` | Stairs | Lépcső | IP20 |
| `pantry` | Pantry | Kamra | IP20 |
| `office` | Office | Dolgozószoba | IP20 |
| `utility` | Utility room | Háztartási helyiség | IP44 |
| `laundry` | Laundry | Mosókonyha | IP44 |
| `closet` | Closet / wardrobe | Gardrób / beépített szekrény | IP20 |
| `workshop` | Workshop | Műhely | IP44 |
| `garage` | Garage | Garázs | IP44 |
| `shed` | Shed | Tároló | IP44 |
| `outdoor` | Outdoor | Kültér | IP44 |
| `other` | Other | Egyéb | IP20 |

Min. IP values are common practice (rule set parameters, `verify`).
