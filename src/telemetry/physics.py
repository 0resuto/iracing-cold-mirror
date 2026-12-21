from typing import Any

MIN_SPEED_KMH = 20.0
BRAKE_THRESHOLD = 0.1
THROTTLE_THRESHOLD = 0.3
SLIP_RATIO_THRESHOLD = 0.15
WHEEL_LOCK_SPEED = 5.0
TC_OVERSPEED_RATIO = 1.15


def calculate_wheel_physics(data: dict[str, Any]) -> dict[str, Any]:
    """Derive wheel-physics flags from a single telemetry frame.

    Returns a new dict (the input is never mutated) containing every key from
    ``data`` plus ``abs_active``, ``tc_active`` and ``wheel_lock``.

    These flags are heuristics approximating ABS activation, traction-control
    intervention and wheel lock from car speed, pedal inputs and wheel speeds.
    They are NOT the official iRacing ABS/TC/wheel-lock flags. The field names
    are kept as-is for API, database and frontend compatibility.
    """
    result = dict(data)

    speed = data.get("speed", 0.0)
    brake = data.get("brake", 0.0)
    throttle = data.get("throttle", 0.0)

    lf = data.get("lf_speed", 0.0)
    rf = data.get("rf_speed", 0.0)
    lr = data.get("lr_speed", 0.0)
    rr = data.get("rr_speed", 0.0)

    abs_active = False
    tc_active = False
    wheel_lock = False

    if speed > MIN_SPEED_KMH:
        if brake > BRAKE_THRESHOLD:
            min_wheel_speed = min(lf, rf, lr, rr)
            slip_ratio = (speed - min_wheel_speed) / speed
            if slip_ratio > SLIP_RATIO_THRESHOLD:
                abs_active = True
            if min_wheel_speed < WHEEL_LOCK_SPEED:
                wheel_lock = True

        if throttle > THROTTLE_THRESHOLD:
            max_rear_speed = max(lr, rr)
            if max_rear_speed > speed * TC_OVERSPEED_RATIO:
                tc_active = True

    result["abs_active"] = abs_active
    result["tc_active"] = tc_active
    result["wheel_lock"] = wheel_lock

    return result
