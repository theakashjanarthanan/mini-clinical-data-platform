# Clarity | Mini Clinical Data Platform

Clarity is a local research tool for Dumroo Problem 3. It processes synthetic clinical data and returns aggregate patient counts. The repository excludes source data, the local database and secrets.

## Run Clarity locally

### 1. Prepare the files

Install **Python 3.13**. The compiled frontend is included. Python serves the interface and API together, so you do not need Node.js or a separate database server.

1. Clone this repository into a writable folder.
2. Use the **dataset/** folder beside **requirements.txt**. If the four files are already there, skip the download. For a fresh checkout, download the synthetic data from **Get the data** in the Dumroo Problem 3 brief. Extract the four CSVs directly into **dataset/** without an extra subfolder. The submission excludes patient data. You can keep the original archive outside the project.

   ```text
   dataset/
   ├── patients.csv
   ├── conditions.csv
   ├── medications.csv
   └── observations.csv
   ```

3. Open a terminal in the folder containing **README.md**, **requirements.txt**, **clarity/** and **web/**. On Windows, open the folder in File Explorer, type `powershell` in the address bar and press Enter.

**No challenge files yet?** You can run the full interface on a small synthetic test case. Run the first two installation commands below, then use the [sample run](#sample-run) instead of the third command. The original four CSVs are required to reproduce the challenge result.

### 2. Install and start

Run the block for your operating system. The first two commands create an isolated environment and install dependencies. The third imports the data and starts Clarity. The initial installation requires internet access.

**Windows PowerShell**

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m clarity --data dataset --operator
```

**macOS or Linux**

```bash
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m clarity --data dataset --operator
```

Clarity looks in `dataset/` automatically on a first launch without `--data`. After you replace the CSVs, stop the app and rerun the last command with `--data dataset` to refresh the snapshot. To use a different folder or the original ZIP, replace `dataset` with its quoted path. Only use the supplied synthetic data and derived tests.

### 3. Open and verify

Keep the terminal open. The first import may take a few minutes. When the terminal shows **Uvicorn running**, open [Clarity](http://127.0.0.1:8000/). With the original dataset, the dashboard should show **1,891,032 input rows** and **66 patients** in the challenge cohort. Open **Validation Lab → Run checks** to confirm all 11 isolated checks pass.

You can also find startup commands in **Resources → Documentation → Run Clarity locally**.

### 4. Stop and restart

Press **Ctrl+C** in the server terminal to stop. Reopen the existing snapshot from the same folder without reinstalling or importing again.

- Windows PowerShell — `.\.venv\Scripts\python.exe -m clarity --operator`
- macOS or Linux — `.venv/bin/python -m clarity --operator`

### Sample run

Use this option in a fresh checkout. It creates a separate input folder and replaces the active local snapshot on a successful import. On Windows PowerShell run

```powershell
.\.venv\Scripts\python.exe -c "from pathlib import Path; from clarity.checks import fixtures; p=Path('.runtime/sample'); p.mkdir(parents=True, exist_ok=True); fixtures(p)"
.\.venv\Scripts\python.exe -m clarity --data .runtime/sample --operator
```

On macOS or Linux replace both executable paths with `.venv/bin/python`. Open http://127.0.0.1:8000/ and expect **10** eligible synthetic patients. Run **Validation Lab → Run checks**. To switch to the challenge dataset later, stop with Ctrl+C and repeat the startup command with `--data dataset`.

### Troubleshooting

| Symptom | What to do |
| --- | --- |
| Python command unavailable | Install Python 3.13 with the Windows launcher or use `python -m venv .venv` if `python --version` reports 3.13. |
| Cannot find requirements.txt or the clarity module | Open the extracted project root and run the commands there. |
| Missing input files or first build required | Check that all four CSV files are directly in `dataset/` and restart with `--data dataset`. |
| Port 8000 is busy | Append `--port 8178` to the start command and open [the alternate address](http://127.0.0.1:8178/). |
| Diagnostics are missing | Restart with `--operator` on a trusted local computer. |

### Operating notes

In later examples, replace `python` with `.\.venv\Scripts\python.exe` on Windows or `.venv/bin/python` on macOS and Linux when using the environment above.

* The default without --operator exposes research features only. Use --operator solely on a trusted local laptop for row-quality reporting and isolated tests. This switch controls which routes exist. It does not authenticate users.
* Stop with Ctrl+C. Run python -m clarity to reopen the last successful store. Pass --port 8123 to change the port. Use `--build-only` to rebuild from `dataset/` without serving, or add `--data PATH` for a different source. Use a single writer and stop the server before rebuilding.
* The local .runtime directory holds private files. Protect this directory with your OS account. Keep it out of uploads. The local key makes repeated imports stable. Losing it changes pseudonyms and date offsets on rebuild. A new successful build replaces the previous snapshot. A failed build stops before publishing.
* Use `--no-shift` only for private comparisons. Validation Lab compares shifted and unshifted membership on isolated synthetic test records.

## Judge walkthrough

1. Dashboard opens with the challenge count and privacy settings. Operators can switch the source chart between input and retained records. Select Open research explorer. Research explorer automatically runs the editable preset. One calendar day later satisfies timing. Same-day results and exactly 5.7% fail. Diagnosis is allowed on any date. Age is calculated at the earliest start, before applying an age limit.
2. Choose Clear all, then one generic drug, to ask a new question. Set a threshold well beyond the data to see a suppressed result. Restore the preset.
3. Open Data quality in operator mode. Check each file against retained + rejected + duplicate rows. Review patient integrity and lab unit conversions, then expand Before & after for synthetic examples. Filter Rows affected per rule by source or outcome. Zero means no hits and a dash marks an inapplicable rule. The decisions table stays private. Each source record number starts at 2 after its header. Record order refers to parsed CSV records, not physical lines.
4. Open Validation lab and run the checks. They use a separate generated folder and in-memory stores. Move the two sliders to test boundary examples. The sliders are educational. The checks use real importer and query functions.
5. Open Privacy center to inspect the protection matrix, output scan, fictional examples and cross-query limits. Use Resources → Query API for live JSON requests, suppression and validation errors. Documentation explains each field.

## Reading normalization counts

Patient integrity covers every correctly shaped condition, medication and observation row before deduplication. Checked equals matched + blank IDs + orphan references. A malformed row is counted separately. A matched reference can still fail another rule. Each removed or rejected record has one final reason, with exact repeats taking precedence over field validation.

Transformation counts cover retained rows only. Multiple dates or ingredients in one record count once per rule. Different rules can overlap, so adding their counts does not give a unique row total. The medication description fallback is a subset of generic mapping. Unit changes are a subset of standardized numeric results. The importer checks that the individual conversion counts sum to the unit-change total and rejection counts sum to rejected rows for each source. Reimport older snapshots once to populate the additional counters.

## Privacy verification

The importer uses a field-specific HMAC with a local secret for patient references, first, last and maiden names, street addresses, Social Security, license, passport, encounter and payer IDs. Patient references share a domain across all four files. Only the private patient key is retained for joins. The other temporary mappings are discarded after verification. Additional location fields and name prefixes and suffixes are omitted. The matrix counts nonblank occurrences on well-formed rows, including duplicates and later exclusions. Distinct counts are per field.

Before publishing a snapshot, Clarity recomputes every distinct replacement, checks for collisions and broken patient links, and tests the staged API. It scans the captured import log for source values and validates six sample JSON responses against their expected structure, trusted labels and identifier patterns. A failed check stops publication. The operator sees aggregate evidence only. Reimport older snapshots to enable this report. The server also blocks restricted JSON fields, common identifier patterns and unexpected count response shapes. No raw source dictionary is needed during serving.

The scan is a regression check for direct disclosures, with limits for short values, coincidental matches and transformed strings. The design relies on projecting only approved clinical data, predefined vocabularies, fixed response fields and aggregate releases. Never share the private database or local secret. This synthetic-data demo does not prevent inference from overlapping queries.

## Query API walkthrough

Open Resources → Query API. Choose an example, edit its JSON and select Run request. Challenge combines all criteria. Diagnosis, Drug and Lab value isolate one filter. On the supplied data, High threshold demonstrates suppression. Invalid unit demonstrates a 422 response. The editor only targets the local count endpoint and does not save requests.

Try 9 and Try 10 use fictional groups to show the release boundary. In the second illustration, one cohort is a known subset of another. Both 12 and 11 are releasable individually, but subtracting the second result can disclose the membership of the known excluded person. For shared use, keep a private history of released cohorts across related users and time. Compare candidate cohorts with prior groups, unions, intersections and complements. Refuse releases that isolate a small subgroup, limit repeated attempts and audit suspicious sequences. This is a proposed control. The demo enforces per-query suppression.

## API and code map

POST /api/count with application/json. Example body for an ingredient-only question

    {"drug":"metformin"}

GET /api/config provides a vocabulary independent of the loaded patient population and the default preset. Diagnosis, drug and lab groups combine by AND. Numeric labs require a matching unit, a decimal string with up to six places and gt, gte, eq, lt or lte. Timing may be any, after or on_or_after relative to the first drug day. Invalid filters return a fixed 422 response. No patient-level endpoint exists. The count response is either a released integer with status released or only status suppressed. GET /api/privacy, GET /api/quality and POST /api/checks exist only in operator mode.

* clarity/pipeline.py validates headers and references, rejects malformed rows and impossible calendar dates, deduplicates exact parsed rows before normalization and writes the indexed SQLite snapshot. Structural CSV errors, conflicting patient identities and missing required headers abort the build. Optional columns outside the defined projection are discarded. No raw field values appear in rejection messages.
* clarity/catalog.json holds local SNOMED, RxNorm and lab mappings for the supplied vocabulary. The code takes priority over descriptions. For unfamiliar codes, normalized labels are matched against whole generic ingredient names, longest first. Combinations contribute to each recognized ingredient. Labels with no matches or common negation cues are rejected as unknown_drug. This assumes product labels, not clinical prose. Brand-only names and unrecognized co-ingredients require review. The vocabulary is a hackathon mapping, not a clinical terminology service. Some source codes have multiple labels. Code-level semantics govern queries.
* Blank end dates are unknown. A malformed or reversed medication STOP leaves the valid START intact because first exposure determines eligibility. We clear the unusable STOP and record the file, record number and reason in the private corrections table after acceptance. Data Quality counts malformed, reversed and blank stops separately. Invalid required dates, malformed condition stops, and missing required dates, numeric units, values or foreign keys still cause rejection. Blank qualitative units are allowed. Text results are privately tokenized, never queried numerically. Globulin g/dL converts to g/L. Three enzyme codes alias [iU]/L to U/L. Absolute mL/min is not assumed equivalent to normalized filtration. Numeric values use scaled integers. Source calendar days remain local to their written dates. A February 29 birthday advances on March 1 in non-leap years.
* A domain-separated HMAC generates stable patient keys. One deterministic nonzero offset of up to 365 days in either direction shifts all retained dates for a patient. We calculate age before shifting. Names, address, government IDs, encounter and payer links, and unnecessary demographics never enter the research store.
* clarity/query.py combines parameterized filters and existence checks. First exposure uses the minimum start across all ingredient matches. Age is monotonic for each patient so its minimum is age at first exposure. Only release() returns a count. clarity/api.py opens read-only connections and restricts browser origins. The local operator has access to the private store. This is not a multi-user deployment.
* The same suppression applies from zero through nine. Two larger groups can differ by one person. A shared service should log cohort membership privately across related users and time, restrict repeated queries, block small set differences and complementary disclosures, audit collusion and review aggregate exports. These cross-query controls are design proposals only.

## Reproducing the checks

The challenge result on the original four files is 66 distinct patients. It is computed from the input each time. To check a release, start with a new extracted copy and install the listed dependencies. Run the command above with the original folder. In Validation Lab, select Run checks to run 11 isolated cases. Check the shifted versus original membership result in the validation table.

The Python suite checks that an invalid optional stop cannot hide an underage first prescription. In both shifted and unshifted tests, the eligible group falls from ten to nine and its count is suppressed. It also covers shuffled columns, a new metformin formulation, timestamps straddling UTC midnight, multiple results per patient, leap-day birthdays, missing catalog entries and safe recovery from a conflicting identity. It exercises every group size from zero to ten for each of four query shapes. Synthetic test folders are generated during the tests.

## Development and tests

Use Node 22.17 or compatible and npm for frontend changes. In a source checkout without web/dist, build the frontend before launching.

    cd web
    npm ci
    npm run build
    npm test
    cd ..
    python -m pytest -q

For browser tests run the operator service on port 8123 with the supplied data. In web run npx playwright install chromium and npm run e2e. CHROME_PATH may identify an installed Chromium executable. The test exercises a released and a suppressed query, diagnostics, theme switching and a phone viewport. The initial demo data must produce a released result. For development, npm run dev proxies /api to the default local port 8000. The compiled app requires no Node service or CDN.

The interface uses Base UI comboboxes, React, Vite, TypeScript, Tailwind, an adapted shadcn/ui button (see web/LICENSE-shadcn.txt), Lucide, React Hook Form, Zod, TanStack Query, Recharts, Sonner and React Router. Layout inspired by Efferd dashboard examples. No third-party dashboard template is required. The CLI uses Python, SQLite, FastAPI, Pydantic and Uvicorn.

Source credit: MITRE Coherent Data Set, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Derived artifacts include normalized vocabulary mappings and aggregate results. Synthetic data only.


## Alternate folders and safety

The staged API must return the expected configuration, permitted release shape and fixed filter error. Validation Lab output must match a separate run on isolated fixtures. Quality reports may vary in integer counts while keeping their prescribed fields and labels. Privacy fields must match the protected header domains. The middleware also checks forbidden keys and identifier patterns. This keeps a surname such as Day from colliding with a fixed test label. Regression tests inject that same word into logs, labels, report fields and unexpected keys to verify that publication stops. If a build stops with unsafe_output, inspect changes to response fields or logging locally without printing source data. The last validated store remains in place.

In Validation Lab, run checks to trace the fictional HbA1c result on row 13 through the decisions ledger. The isolated release examples use the backend count function on ten eligible cases and then on nine after moving one test. The interactive slider in Query API remains a teaching simulation.
