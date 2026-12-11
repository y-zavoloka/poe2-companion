from .filter_engine import compile_filter

FILTER_OPTIONS = {
    "profile": "start",
    "theme": "green",
    "build": "generic",
    "mapTier": 15,
    "audio": True,
}
SAMPLE_ITEM = {
    "name": "Divine Orb",
    "Class": "Stackable Currency",
    "BaseType": "Divine Orb",
    "Rarity": "Normal",
    "StackSize": 1,
}
SAMPLE_CATALOG = {
    "defaults": FILTER_OPTIONS,
    "builds": {
        "generic": {"label": "General", "weaponClasses": [], "gearClasses": [], "focusBases": []}
    },
    "themes": {
        "green": {
            "label": "Green",
            "styles": {
                "valuable": {
                    "fontSize": 42,
                    "text": "#FFFFFF",
                    "background": "#302220",
                    "border": "#DAA520",
                    "sound": {"id": 2, "volume": 200},
                }
            },
        }
    },
    "rules": [
        {
            "id": "divine",
            "label": "Valuable currency",
            "action": "Show",
            "conditions": [["BaseType", "==", ["Divine Orb"]]],
            "style": "valuable",
        },
        {"id": "show-rest", "label": "Show remaining items", "action": "Show", "conditions": []},
    ],
    "scenarios": {
        "currency": {"label": "Currency sample", "areaLevel": 79, "items": [SAMPLE_ITEM]}
    },
    "currencyFamilies": {},
}
SAMPLE_PRESET_REQUEST = {"name": "League start", "options": FILTER_OPTIONS}
SAMPLE_PRESET = {
    **SAMPLE_PRESET_REQUEST,
    "id": "b8690ccf-dc50-4b24-a3ae-94ec90110438",
    "createdAt": "2026-12-11T12:00:00Z",
    "catalog": None,
}
COMPILED_SAMPLE = compile_filter(SAMPLE_CATALOG, {})
PREVIEW_SAMPLE = {
    "options": FILTER_OPTIONS,
    "scenario": {
        "id": "currency",
        "label": "Currency sample",
        "areaLevel": 79,
        "compareFootprints": False,
    },
    "items": [
        {
            "item": {**SAMPLE_ITEM, "AreaLevel": 79, "ItemLevel": 79},
            "ruleId": "divine",
            "style": SAMPLE_CATALOG["themes"]["green"]["styles"]["valuable"],
            "visible": True,
            "source": "scenario",
        }
    ],
    "currencyFamilies": [],
    "rules": COMPILED_SAMPLE["rules"],
    "filterText": COMPILED_SAMPLE["text"],
}
