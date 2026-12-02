# Aarnya — two-minute demo script

Six screens, roughly twenty seconds each. The order builds one argument:
*here is the problem, here is what we can honestly say about it, here is what
an officer does on Tuesday morning, and here is why you should believe any of
it.*

**Before recording**

```bash
python -m uvicorn api.main:app --port 8000     # terminal 1
cd web && npm run dev                          # terminal 2
```

Open `http://localhost:5173` at **1600 × 950**. The screenshots in
`web/screenshots/` are all taken at that size.

One housekeeping note: the dispatch log and the report queue start empty. That
is deliberate — nothing in this system is pre-populated with invented
activity. The ORANGE draft you compose in step 4 will be the first entry.

---

## 0:00 — `/command` · the squeeze

> "Sanjay Gandhi National Park holds 54 adult leopards in 104 square
> kilometres, surrounded by 6.2 million people. This is every one of those
> people, mapped against the forest edge they live on."

**Click:** nothing yet. Let the three columns land.

**Point at:**

- The KPI strip: **54 leopards**, **26.34 per 100 km²**, **6.2 M residents**,
  **685 cells**.
- The map's margins — the city pressing on the park boundary. That dark band
  of urban fabric is the argument.
- **The interface, plotted**: cells fall along `forest + built-up ≈ 1`. The
  dangerous cells are the ones in the middle of that band, not the pure
  forest and not the pure city.

> "Conflict does not happen in the forest and it does not happen downtown. It
> happens on the line where they meet, and the chart shows that line is almost
> perfectly diagonal."

**Click:** the **Habitat** layer button, then back to **Tier**.

---

## 0:20 — `/forecast` · the honest model

> "Before I show you what Aarnya predicts, I want to show you what it cannot."

**Point at the banner:** *Explanatory driver model · not yet predictive ·
needs multi-year panel.*

**Point at the two cross-validation numbers, side by side:**

| Random folds | Spatial blocks |
|---|---|
| **+0.13** | **−0.44** |

> "Hold out a random sample of cells and the model looks useful. Hold out a
> whole region — which is the question an officer actually asks — and it
> scores worse than guessing the average. One period of satellite data is not
> enough to forecast a new area, and we say so on the page rather than
> shipping the first number and hoping nobody asks for the second."

**Point at the one robust result:** slope. Each standard deviation multiplies
the odds of a loss event by **0.03**. Steep ground resists clearing.

> "That survives every specification. The rest is a driver diagnostic, not a
> forecaster."

---

## 0:40 — `/register` · a red cell

> "So what *can* it do? It can rank 685 square kilometres so a division with
> twelve people knows where to start."

**Click:** the top row, **C228**.

**Point at the drawer:**

- Exposure **99.2**, rank 1 of 685.
- Interface **0.981** — almost the maximum possible.
- **41,256** people per km², **49%** forest, **50%** built-up.
- Escalation triggers: habitat loss **fired, live**. Camera presence and
  verified reports: **no data, pending**.

> "Note what it does *not* do. Two of three triggers have no data, so the rule
> says hold. Aarnya ranks this cell by exposure and refuses to escalate it. A
> system that escalated on one trigger would be a system people learn to
> ignore."

**Click:** **Draft alert for this cell**.

---

## 1:00 — `/alerts` · the ORANGE draft

The composer opens with **C228** already selected.

**Point at the message.** It is the section 9 template, verbatim:

> *Stay indoors after dark. Bring pets and livestock inside. Do NOT go out to
> look for it. Keep children indoors.*

> "That wording was written to keep people indoors rather than draw a crowd.
> If Aarnya screams every time a leopard appears, you create crowds, crowds
> create panic, and mobs are what actually get people and leopards killed."

**Click:** **Create draft** → the confirm panel appears → **the dispatch
button is disabled.**

> "Nothing can be sent without a named operator. There is no auto-send path in
> this system at all."

**Type** a name → **Confirm dispatch**.

**Point at the result:** status **prepared**, provider **wa.me deep link**,
four recipient groups.

> "Not 'sent'. Prepared. No WhatsApp credentials are committed to this
> repository, so it falls back to a deep link an operator reviews and sends by
> hand — and Aarnya never claims a delivery that did not happen. The dispatch
> is now in the audit trail with its timestamp, tier, cell, channel and
> operator."

---

## 1:20 — `/timeline` · validation

> "Four interactions are documented in the WCS two-year report. Here is Aarnya
> checked against all four, including the two that embarrass it."

**Point at the banner:** *Grid buffer 2 km. Documented leopard movement up to
9 km. Two of four documented events fall outside the current extent.*

**Point at Gorai-Uttan and Vasai Fort:** marked **out of grid**, 6.32 km and
5.02 km beyond the edge.

> "We could have dropped those two and shown you a cleaner slide. They are a
> methodological limitation, not a data error — the documented animal ranged
> nine kilometres, and our buffer is two."

**Point at Film City and Aarey, the two dual figures:**

| Event | Exact cell | 2 km neighbourhood |
|---|---|---|
| Film City | 7.6 | **52.1** |
| Aarey Milk Colony | 8.8 | **59.5** |

> "The exact cells score low, because the Aarey coordinate sits in a
> 98%-forest square where almost nobody lives. The neighbourhoods score high.
> We are not claiming exact-cell alignment — a leopard ranges kilometres, so
> the neighbourhood, not the one-kilometre cell, is the right unit of
> analysis."

---

## 1:40 — `/method` · provenance and cost

> "Last thing. Everything you have seen is either labelled Live or labelled
> Pending, and here is the whole list."

**Point at the provenance table:** **7 live, 3 pending**. Camera-trap
presence, attack records and citizen reports are pending with the reason
attached — a data-sharing agreement, an RTI application, a field deployment.

**Point at the thresholds:** Priority ≥ 72.91 (97th percentile), Elevated
≥ 55.34 (89th), Watch ≥ 27.28 (71st). Counts 21 / 55 / 123 / 486.

> "Percentiles of the real distribution, not round numbers chosen to look
> decisive. Anyone can check them."

**Point at the cost table:**

| | |
|---|---|
| Tamil Nadu AI leopard alert system | **₹7.24 crore** |
| Aarnya pilot | **₹40–65 lakh** |
| Satellite imagery, MegaDetector, EarthRanger | **₹0** |
| LoRaWAN telemetry | no SIM, no monthly bill |

> "The software is free because every component is open. The money goes into
> poles, panels, batteries and the people who answer the alerts. That is the
> difference between a system a division can run and a system a division can
> only watch a demo of."

---

## Closing line

> "Aarnya tells you where the city is pressing hardest on the park, ranks 685
> square kilometres so twelve people know where to stand, and is honest about
> the two thirds of its own evidence base it does not yet have."

---

## If asked a hard question

**"Why is your model's R² so low?"**
Because it is one before-and-after interval with no temporal structure. We
show the spatial cross-validation score precisely so nobody mistakes 18% for
a forecast. A multi-year NDVI panel makes the same route a real forecaster
with no structural change to the code.

**"Is the camera network real?"**
No, and the screen says so twice. The feed is pending a data-sharing
agreement; MegaDetector is not running here because Windows Application
Control blocks PyTorch. The upload and inference endpoint is real and returns
`inference_ran: false` with an empty detection list. We never render a
fabricated detection.

**"Is that a leopard corridor?"**
It is a modelled low-resistance route between the two forest blocks. We do not
call it a corridor and we have no movement data to call it one. The highway
and railway that run through that gap are not even in the surface yet, and
`/corridors` states that beside the result.

**"Does it work without internet?"**
Yes. `npm run build` produces a bundle that renders every data layer with the
tile server unreachable — `scripts/offline-check.mjs` verifies exactly that by
blocking every external host and loading all eleven routes.
