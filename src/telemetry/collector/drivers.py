import math


def safe_int(val, default=0) -> int:
    try:
        if math.isnan(val):
            return default
        return int(val)
    except (ValueError, TypeError):
        return default


def build_session_drivers(drivers: list[dict]) -> list[dict]:
    """Build the session-driver payload shared by IBT and live iRacing readers."""
    return [
        {
            "CarIdx": driver.get("CarIdx"),
            "UserName": driver.get("UserName"),
            "CarNumber": driver.get("CarNumber"),
            "CarClassID": driver.get("CarClassID"),
            "CarClassShortName": driver.get("CarClassShortName"),
            "CarScreenName": driver.get("CarScreenName"),
            "CarScreenNameShort": driver.get("CarScreenNameShort"),
            "TeamName": driver.get("TeamName"),
            "IRating": driver.get("IRating"),
            "LicLevel": driver.get("LicLevel"),
            "LicSubLevel": driver.get("LicSubLevel"),
            "LicString": driver.get("LicString"),
            "LicColor": driver.get("LicColor"),
            "StartingPosition": driver.get("StartingPosition"),
            "IsSpectator": driver.get("IsSpectator"),
            "IsPaceCar": driver.get("CarIsPaceCar", driver.get("IsPaceCar")),
            "CarPath": driver.get("CarPath"),
            "CarID": driver.get("CarID"),
            "CarClassRelSpeed": driver.get("CarClassRelSpeed"),
            "CarClassEstLapTime": driver.get("CarClassEstLapTime"),
            "CarClassMaxFuelPct": driver.get("CarClassMaxFuelPct"),
            "CarClassWeightPenalty": driver.get("CarClassWeightPenalty"),
            "CarClassPowerAdjust": driver.get("CarClassPowerAdjust"),
            "CarClassDryTireSetLimit": driver.get("CarClassDryTireSetLimit"),
            "CarClassColor": driver.get("CarClassColor"),
        }
        for driver in drivers
    ]
