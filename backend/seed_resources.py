"""Reset and seed Member 4 demo data (inventory + responders).

Run from backend/ with the venv active:  python seed_resources.py
WARNING: clears inventory, allocations, shortages, responders, assignments, notifications.
"""
from app import app
from extensions import db
from resource_models import (InventoryItem, AllocationRecord, Shortage,
                             Responder, Assignment, ResponderNotification)

DEPOTS = {
    "Mangaluru": (12.9141, 74.8560),
    "Udupi": (13.3409, 74.7421),
    "Kundapura": (13.6269, 74.6931),
    "Bengaluru": (12.9716, 77.5946),
    "Shivamogga": (13.9299, 75.5681),
    "Hubballi": (15.3647, 75.1240),
}

# (name, category, unit, quantity, depot)
INVENTORY = [
    ("Drinking water tankers", "water", "litres", 20000, "Mangaluru"),
    ("Drinking water tankers", "water", "litres", 12000, "Udupi"),
    ("Water pouches", "water", "litres", 30000, "Bengaluru"),
    ("Food packets", "food", "packets", 5000, "Mangaluru"),
    ("Food packets", "food", "packets", 3000, "Kundapura"),
    ("Ration kits", "food", "packets", 8000, "Bengaluru"),
    ("Medical kits", "medical", "kits", 150, "Udupi"),
    ("Medical kits", "medical", "kits", 300, "Bengaluru"),
    ("Blankets", "blankets", "pieces", 2000, "Shivamogga"),
    ("Blankets", "blankets", "pieces", 4000, "Hubballi"),
    ("Relief tents", "shelter", "tents", 60, "Mangaluru"),
    ("Relief tents", "shelter", "tents", 120, "Bengaluru"),
]

RESPONDERS = [
    ("Ravi Kumar", "9000000001", "Mangaluru"),
    ("Anita Shetty", "9000000002", "Udupi"),
    ("Suresh Naik", "9000000003", "Kundapura"),
    ("Priya Gowda", "9000000004", "Shivamogga"),
    ("Imran Khan", "9000000005", "Bengaluru"),
]


def seed():
    try:
        for model in (ResponderNotification, Assignment, AllocationRecord, Shortage,
                      Responder, InventoryItem):
            model.query.delete()

        for name, cat, unit, qty, depot in INVENTORY:
            lat, lon = DEPOTS[depot]
            db.session.add(InventoryItem(name=name, category=cat, unit=unit,
                                         total_quantity=qty, available_quantity=qty,
                                         location_name=depot, lat=lat, lon=lon))
        for name, phone, city in RESPONDERS:
            lat, lon = DEPOTS[city]
            db.session.add(Responder(name=name, phone=phone, lat=lat, lon=lon))
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise
    print(f"Seeded {len(INVENTORY)} inventory items and {len(RESPONDERS)} responders.")


if __name__ == "__main__":
    with app.app_context():
        seed()