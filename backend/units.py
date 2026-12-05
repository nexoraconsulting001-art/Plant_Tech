"""The unit a product is sold in (the app's src/units.ts has the same list).

Every unit takes decimals (owner, Dec 2026: 1.5 pieces too; quantities keep 3 decimals). Pieces and packs are
counted (10 pcs = 10 items); weight, volume and length are measured (1.5 kg = 1 item). Plants are always pieces:
a product in a plant category is saved as "pcs" whatever was asked. Products saved before units existed have
none and count as "pcs".
"""
import re
from typing import Literal

Unit = Literal["pcs", "bag", "packet", "tray", "kg", "g", "litre", "ml", "metre"]
DECIMAL_UNITS = {"kg", "g", "litre", "ml", "metre"}
SHORT = {"pcs": "pcs", "bag": "bag", "packet": "pkt", "tray": "tray",
         "kg": "kg", "g": "g", "litre": "L", "ml": "ml", "metre": "m"}  # as printed on the customer's bill
UNITS = set(SHORT)
_PLANT = re.compile(r"plant|succulent|cact|tree|shrub|herb|sapling|bonsai|पौध")


def is_plant_category(name: str | None) -> bool:
    """'Indoor Plants', 'Succulents', 'Cacti', 'Trees', 'पौधे'… (not Seeds, Pots, Soil)."""
    return bool(_PLANT.search((name or "").lower()))


def unit_of(value: str | None) -> str:
    return value if value in UNITS else "pcs"


def measured(unit: str | None) -> bool:
    """kg, g, litre, ml, metre (priced per kg); pieces and packs are counted."""
    return unit_of(unit) in DECIMAL_UNITS


def count(line: dict) -> float:
    """How many items a bill line adds to "3 items": its quantity, or 1 for 1.5 kg of something."""
    return 1 if measured(line.get("unit")) else line["quantity"]


def qty_text(n: float) -> str:
    """1.5 -> "1.5", 2.0 -> "2", 12345.678 -> "12345.678": up to 3 decimals, none trailing."""
    return f"{round(float(n), 3):.3f}".rstrip("0").rstrip(".")


def short(unit: str | None) -> str:
    return SHORT.get(unit or "", "")
