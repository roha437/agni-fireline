from backend.data.synthetic_generator import generate
from backend.data.dataset_loader import load
from backend.data.validation import inspect


def test_spatial_and_reproducible():
    path = generate()
    original = {p.name:p.read_bytes() for p in path.iterdir()}
    assert original == {p.name:p.read_bytes() for p in generate().iterdir()}
    data = load(path)
    assert not inspect(data)["issues"]
    t = data["terrain"]
    assert len(t)==len(t.drop_duplicates(["row","column"]))==4096
    assert t.cell_id.is_unique
    assert load(generate(43))["terrain"].elevation_m.tolist()!=t.elevation_m.tolist()
