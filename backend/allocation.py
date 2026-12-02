"""Requirement calculation + weighted resource allocation (urgency, distance, availability)."""
import math

# per person per day; categories must match InventoryItem.category
RATES = {
    "water": 3.0,      # litres
    "food": 2.0,       # packets/meals
    "medical": 0.05,   # kits
    "blankets": 1.0,
    "shelter": 0.2,    # tents (5 people each)
}

DEFAULT_WEIGHTS = {"urgency": 0.5, "distance": 0.3, "availability": 0.2}
MAX_DISTANCE_KM = 500.0


def calculate_requirements(people, days=1, categories=None):
    cats = categories or RATES.keys()
    return {c: math.ceil(people * days * RATES[c]) for c in cats if c in RATES}


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def score_pair(urgency, distance_km, available, required, w=DEFAULT_WEIGHTS):
    """Weighted score in [0,1]; higher = allocate first."""
    u = max(1, min(urgency, 5)) / 5.0
    d = 1 - min(distance_km / MAX_DISTANCE_KM, 1.0)
    a = min(available / required, 1.0) if required > 0 else 0.0
    return round(w["urgency"] * u + w["distance"] * d + w["availability"] * a, 4)


def allocate(requests, items, weights=DEFAULT_WEIGHTS):
    """
    requests: [{id, urgency(1-5), lat, lon, needs: {category: qty}}]
    items:    list of InventoryItem (read only; caller applies the deductions)
    Returns (plan, shortages).
    """
    stock = {i.id: i.available_quantity for i in items}
    remaining = {r["id"]: dict(r["needs"]) for r in requests}
    plan, shortages = [], []

    categories = {c for r in requests for c in r["needs"]}
    for cat in categories:
        depots = [i for i in items if i.category == cat]
        pairs = []
        for r in requests:
            need = r["needs"].get(cat, 0)
            if need <= 0:
                continue
            for it in depots:
                dist = haversine_km(r["lat"], r["lon"], it.lat, it.lon)
                s = score_pair(r["urgency"], dist, stock[it.id], need, weights)
                pairs.append((s, r, it, dist))
        pairs.sort(key=lambda p: p[0], reverse=True)

        for s, r, it, dist in pairs:
            need = remaining[r["id"]].get(cat, 0)
            qty = min(need, stock[it.id])
            if qty <= 0:
                continue
            stock[it.id] -= qty
            remaining[r["id"]][cat] = need - qty
            plan.append({"request_id": r["id"], "item_id": it.id, "category": cat,
                         "quantity": qty, "score": s, "distance_km": round(dist, 1)})

    for r in requests:
        for cat, need in r["needs"].items():
            left = remaining[r["id"]].get(cat, 0)
            if left > 0:
                shortages.append({"request_id": r["id"], "category": cat, "required": need,
                                  "allocated": need - left, "shortfall": left})
    return plan, shortages
