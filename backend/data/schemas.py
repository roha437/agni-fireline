from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
FIELDS = {k: v.split() for k, v in {
    "terrain": "cell_id row column elevation_m slope_degrees aspect_degrees terrain_type accessibility",
    "vegetation": "cell_id vegetation_type vegetation_density fuel_load fuel_moisture burnable",
    "weather": "timestamp simulation_minute temperature_c humidity_pct wind_speed_kmh wind_direction_deg rainfall_mm",
    "resources": "agent_id agent_type initial_row initial_column movement_speed maximum_capacity consumption_rate cooldown_steps suppression_radius availability",
    "ignition": "scenario_id ignition_row ignition_column ignition_time initial_intensity",
}.items()}
