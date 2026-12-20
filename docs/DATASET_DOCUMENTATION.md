# AGNI synthetic data and imports

Run from the repository root in PowerShell with the existing Python 3.12 virtual environment and Node 24 frontend dependencies.

~~~powershell
.\.venv\Scripts\python.exe -c "from backend.data.synthetic_generator import generate; from backend.data.preprocessing import process; print(generate(42)); print(process('synthetic-42', True)['after'])"
~~~

The local TypeScript terrain generator supplies correlated fractal noise, ridges, vegetation and lake masks. Elevation differences over 100 m spacing give slope via atan of gradient magnitude and downslope compass aspect via atan2. Coordinates run south and east from the northwest corner, 0 through 63. Index = 64 row + column. Each cell covers 1 ha, total 40.96 square km. No geographic registration or field measurements are implied.

Each seed writes five CSV files and scenarios.json in data/synthetic/SEED. Regeneration replaces those outputs. See backend/data/schemas.py for required headers.

* terrain uses cell_id, row, column, elevation in metres, slope [0,90) and aspect [0,360) in degrees and accessibility [0,1]. Ridge means slope above 15 degrees on vegetated land.
* vegetation joins by cell_id. Density and moisture are fractions, fuel is equivalent tonnes/ha and burnable is binary.
* weather starts at an arbitrary UTC epoch. Simulation minutes advance by ten through 1440. Temperature in Celsius and humidity in percent follow opposite daily sinusoids around the seeded initial values. Wind is km/h FROM compass degrees. Rain mm per interval is zero.
* resources mirror frontend agent spawns and configuration. Speed is cells per step, capacity abstract units, consumption units per step, cooldown in steps, radius in cells and availability binary.
* ignition uses grid coordinates, elapsed minutes and intensity [0,1]. Eight named scenario definitions contain overrides for the base data. Wind Shift refers to the existing startShift event. These are scenario inputs, not recorded observations.

For future imports put exactly one CSV or JSON records array per required table in data/raw/NAME with an alphanumeric NAME. Use raw-NAME as datasetId. No synthetic substitution occurs. The five tables are required. Scenario definitions are optional context outside the table importer.

Cleaning recognizes elevation_ft times 0.3048, temperature_f minus 32 then times 5/9, wind_speed_ms times 3.6 and fuel_moisture_pct divided by 100. It converts numeric fields and boolean flags, removes exact duplicates and fills missing elevation, moisture and density by nearest grid point. Interior temperature, humidity and wind speed gaps use linear interpolation on the sorted ten-minute series. This retrospective interpolation is excluded from training. Other gaps, inconsistent identifiers, out-of-range numbers and coordinate or cadence errors require review.

Quality reports count missing required entries over rows times required columns, duplicate excess rows over total rows and mapped headers over expected headers. Before counts use canonical headers before conversion. GET quality previews cleaning. POST preprocess writes quality.json and, on success, cleaned tables and joined cells.csv under data/processed/raw-NAME or the synthetic seed's processed directory. Raw files remain untouched. Check the latest report before using previously exported files.

## Part 2 scenario exports

For the calibrated protocol, backend/export.cjs uses the existing simulator. One to five evenly spaced positions in a seeded list of fueled interior cells start simultaneously at intensity 0.72. The terrain generator varies vegetation, moisture and topography. NumPy draws temperature 25-41 C, humidity 12-50%, wind 5-54 km/h FROM 0-359 degrees and base fuel moisture 0.09-0.32. The seed modulo four determines steady weather, a 180 degree reversal, a gust of 18 km/h or failure of the first agent. Failure runs use nearest dispatch. The others use no intervention. The event precedes extraction at floor(steps/3), provided fire is still active.

The 50-run configuration included 8 steady, 19 reversal, 12 gust and 11 failure scenarios. The 100-run configuration included 18 steady, 31 reversal, 25 gust and 26 failure scenarios. These are assigned conditions. An early extinction may prevent a scheduled change. Configuration, ignition indices, seeds and partition membership are saved with each report.

Use 10-200 scenarios and 2-36 steps. Node exports one world at a time. Compact JSON records contain only exposure features, label and group, plus scenario configuration. Data are cached under data/synthetic/experiments by source fingerprint, seed and step count. Only exposure tables accumulate in Python. The two reports used a fingerprint including renderer and test sources. Those unrelated files are now excluded. All 150 exports were replayed and matched byte for byte under the revised key.

## Historical cell observations for future ignition studies

The optional read-only checker accepts one UTF-8 CSV with headers or JSON array of records per grid and source. It operates independently of the five-table scenario importer. No official observations have been supplied.

~~~powershell
.\.venv\Scripts\python.exe -m backend.data.observations observations.csv --source "Provider and release" --mapping columns.json
~~~

Omit --mapping for canonical headers. A mapping file such as {"wind_direction_deg":"bearing","initial_ignition":"new_start"} maps canonical names to source columns. The CLI prints provenance, file digest, field mapping and counts. The Python function observations returns the normalized rows and that report. Preserve original files, licensing, survey coverage, projection, grid registration, timestamp conventions and the report together.

- Provide cell_id, row and column (integers 0 through 63 for coordinates), timestamp (ISO 8601 with timezone), elevation_m, slope_degrees, vegetation_type, vegetation_density and fuel_moisture (both fractions).
- Provide temperature_c, humidity_pct, wind_speed_kmh, wind_direction_deg (FROM in [0,360)) and fire_state at observation time. Use unburned, burning, burned, suppressed or non_burnable.
- Optional initial_ignition must be present throughout a labelled file. Use 1 for a documented independent start on a currently unburned cell within the following ten minutes. Use 0 for confirmed absence in a fully observed interval. Omit the field for unlabelled data. Never convert missing reports, simulated ignition coordinates or fire spread into independent occurrence labels.

The checker rejects duplicate cell times and inconsistent coordinates. It cannot establish observational completeness or ignition cause. Before any future training, restrict to eligible unburned cells, verify labels independently, exclude post-event information and hold out independent spatial and temporal groups. No classifier is fit or activated by this command.
