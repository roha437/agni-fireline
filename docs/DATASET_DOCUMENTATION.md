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
