"""Requirement calculation + weighted resource allocation (urgency, distance, availability)."""
import math

# categories must match InventoryItem.category
# daily consumables scale with people * days; one-time durables scale with people only
RATES = {
    "water": 3.0,      # litres per person per day
    "food": 2.0,       # packets/meals per person per day
    "medical": 0.05,   # kits per person per day
    "blankets": 1.0,   # per person
    "shelter": 0.2,    # tents per person (5 people each)
}
ONE_TIME_CATEGORIES = {"blankets", "shelter"}

DEFAULT_WEIGHTS = {"urgency": 0.5, "distance": 0.3, "availability": 0.2}
MAX_DISTANCE_KM = 500.0


def calculate_requirements(people, days=1, categories=None):
    if people < 0 or days <= 0:
        raise ValueError("people must be >= 0 and days must be > 0")
    if isinstance(categories, str):
        cats = [categories]
    else:
        cats = categories or RATES.keys()
    return {
        c: math.ceil(people * (1 if c in ONE_TIME_CATEGORIES else days) * RATES[c])
        for c in cats if c in RATES
    }


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1.0, max(0.0, a))))


def score_pair(urgency, distance_km, available, required, w=DEFAULT_WEIGHTS):
    """Weighted score in [0,1]; higher = allocate first."""
    u = max(1, min(urgency, 5)) / 5.0
    d = 1 - min(max(distance_km, 0.0) / MAX_DISTANCE_KM, 1.0)
    a = max(0.0, min(available / required, 1.0)) if required > 0 else 0.0
    wu = w.get("urgency", DEFAULT_WEIGHTS["urgency"])
    wd = w.get("distance", DEFAULT_WEIGHTS["distance"])
    wa = w.get("availability", DEFAULT_WEIGHTS["availability"])
    return round(wu * u + wd * d + wa * a, 4)


def allocate(requests, items, weights=DEFAULT_WEIGHTS):
    """
    requests: [{id, urgency(1-5), lat, lon, needs: {category: qty}}]
    items:    list of InventoryItem (read only; caller applies the deductions)
    Returns (plan, shortages).
    """
    stock = {i.id: i.available_quantity for i in items}
    remaining = {idx: dict(r["needs"]) for idx, r in enumerate(requests)}
    plan, shortages = [], []

    categories = {c for r in requests for c in r["needs"]}
    for cat in categories:
        depots = [
            i for i in items
            if i.category == cat and stock[i.id] > 0 and i.lat is not None and i.lon is not None
        ]
        pairs = []
        for idx, r in enumerate(requests):
            need = r["needs"].get(cat, 0)
            if need <= 0 or r.get("lat") is None or r.get("lon") is None:
                continue
            for it in depots:
                dist = haversine_km(r["lat"], r["lon"], it.lat, it.lon)
                s = score_pair(r["urgency"], dist, stock[it.id], need, weights)
                pairs.append((s, idx, r, it, dist))
        pairs.sort(key=lambda p: (p[0], -p[4]), reverse=True)

        for s, idx, r, it, dist in pairs:
            need = remaining[idx].get(cat, 0)
            qty = min(need, stock[it.id])
            if qty <= 0:
                continue
            stock[it.id] -= qty
            remaining[idx][cat] = need - qty
            plan.append({"request_id": r["id"], "item_id": it.id, "category": cat,
                         "quantity": qty, "score": s, "distance_km": round(dist, 1)})

    for idx, r in enumerate(requests):
        for cat, need in r["needs"].items():
            if need <= 0:
                continue
            left = remaining[idx].get(cat, 0)
            if left > 0:
                shortages.append({"request_id": r["id"], "category": cat, "required": need,
                                  "allocated": need - left, "shortfall": left})
    return plan, shortages
