import math
import pandas as pd
from .synthetic_generator import simulate


def predictors(cells, frame):
    """One example per exposed destination, using only the current snapshot."""
    w = frame["weather"]
    angle = math.radians(w["windFromDeg"])
    east, south = -math.sin(angle), math.cos(angle)
    eligible = set(frame["eligible"])
    sources = {}
    for i, intensity in frame["fires"]:
        r, c = divmod(i, 64)
        for y in range(max(0, r-1), min(64, r+2)):
            for x in range(max(0, c-1), min(64, c+2)):
                j = y*64+x
                if j in eligible:
                    d = math.hypot(y-r, x-c)
                    sources.setdefault(j, []).append((intensity, d*100,
                        ((x-c)*east+(y-r)*south)/d,
                        (cells[j]["elevationM"]-cells[i]["elevationM"])/(100*d)))
    for j, neighbors in sources.items():
        a = cells[j]
        r, c = divmod(j, 64)
        density = [cells[y*64+x]["vegetationDensity"]
                   for y in range(max(0, r-1), min(64, r+2))
                   for x in range(max(0, c-1), min(64, c+2)) if (y,x) != (r,c)]
        strength, distance, alignment, grade = zip(*neighbors)
        moisture = a["fuelMoisture"]
        yield j, dict(slope=a["slopeDeg"], aspect=a["aspectDeg"] % 360,
                      windEast=east*w["windSpeedKmh"], windSouth=south*w["windSpeedKmh"],
                      windAlignment=max(alignment), temperature=w["temperatureC"],
                      humidity=w["humidityPct"], fuel=a["remainingFuel"]*(1-moisture),
                      moisture=moisture, dryness=1-moisture, density=a["vegetationDensity"],
                      neighborDensity=sum(density)/len(density), activeCount=len(neighbors),
                      intensity=sum(strength), distance=min(distance), uphill=max(grade))


def examples(seed, steps):
    state, _ = simulate(seed, steps)
    rows = []
    for frame in state["frames"]:
        labels = set(frame["ignited"])
        for j, features in predictors(state["cells"], frame):
            rows.append(dict(**features, target=int(j in labels), group=seed))
    return pd.DataFrame(rows)
