from telemetry.physics import (
    BRAKE_THRESHOLD,
    MIN_SPEED_KMH,
    SLIP_RATIO_THRESHOLD,
    TC_OVERSPEED_RATIO,
    THROTTLE_THRESHOLD,
    WHEEL_LOCK_SPEED,
    calculate_wheel_physics,
)


def _frame(**overrides):
    base = {
        "speed": 100.0,
        "brake": 0.0,
        "throttle": 0.0,
        "lf_speed": 100.0,
        "rf_speed": 100.0,
        "lr_speed": 100.0,
        "rr_speed": 100.0,
    }
    base.update(overrides)
    return base


def test_input_dict_is_not_mutated():
    data = _frame(brake=1.0, lf_speed=2.0, rf_speed=2.0, lr_speed=2.0, rr_speed=2.0)
    snapshot = dict(data)

    result = calculate_wheel_physics(data)

    assert data == snapshot
    assert "abs_active" not in data
    assert "tc_active" not in data
    assert "wheel_lock" not in data
    assert result is not data
    assert result["abs_active"] is True
    assert result["wheel_lock"] is True


def test_no_flags_below_minimum_speed():
    data = _frame(
        speed=MIN_SPEED_KMH - 5.0,
        brake=1.0,
        throttle=1.0,
        lf_speed=0.0,
        rf_speed=0.0,
        lr_speed=60.0,
        rr_speed=60.0,
    )

    result = calculate_wheel_physics(data)

    assert result["abs_active"] is False
    assert result["tc_active"] is False
    assert result["wheel_lock"] is False


def test_no_flags_at_minimum_speed_boundary():
    data = _frame(
        speed=MIN_SPEED_KMH,
        brake=1.0,
        throttle=1.0,
        lf_speed=0.0,
        rf_speed=0.0,
        lr_speed=60.0,
        rr_speed=60.0,
    )

    result = calculate_wheel_physics(data)

    assert result["abs_active"] is False
    assert result["tc_active"] is False
    assert result["wheel_lock"] is False


def test_braking_with_wheel_speed_deficit_sets_abs_and_wheel_lock():
    # min wheel speed 4 km/h is below WHEEL_LOCK_SPEED and gives a large slip ratio
    data = _frame(
        brake=BRAKE_THRESHOLD + 0.5, lf_speed=4.0, rf_speed=60.0, lr_speed=70.0, rr_speed=80.0
    )

    result = calculate_wheel_physics(data)

    assert WHEEL_LOCK_SPEED > 4.0
    assert result["abs_active"] is True
    assert result["wheel_lock"] is True
    assert result["tc_active"] is False


def test_slip_ratio_at_threshold_does_not_set_abs():
    speed = 100.0
    min_wheel_speed = speed * (1.0 - SLIP_RATIO_THRESHOLD)

    result = calculate_wheel_physics(
        _frame(brake=0.5, lf_speed=min_wheel_speed, rf_speed=100.0, lr_speed=100.0, rr_speed=100.0)
    )

    assert result["abs_active"] is False
    assert result["wheel_lock"] is False


def test_slip_ratio_below_threshold_does_not_set_abs():
    speed = 100.0
    min_wheel_speed = speed * (1.0 - SLIP_RATIO_THRESHOLD + 0.05)

    result = calculate_wheel_physics(
        _frame(brake=0.5, lf_speed=min_wheel_speed, rf_speed=100.0, lr_speed=100.0, rr_speed=100.0)
    )

    assert result["abs_active"] is False
    assert result["wheel_lock"] is False


def test_slip_ratio_above_threshold_sets_abs_without_lock():
    speed = 100.0
    min_wheel_speed = speed * (1.0 - SLIP_RATIO_THRESHOLD - 0.05)

    result = calculate_wheel_physics(
        _frame(brake=0.5, lf_speed=min_wheel_speed, rf_speed=100.0, lr_speed=100.0, rr_speed=100.0)
    )

    assert min_wheel_speed >= WHEEL_LOCK_SPEED
    assert result["abs_active"] is True
    assert result["wheel_lock"] is False


def test_brake_at_threshold_does_not_set_abs():
    result = calculate_wheel_physics(
        _frame(brake=BRAKE_THRESHOLD, lf_speed=10.0, rf_speed=10.0, lr_speed=10.0, rr_speed=10.0)
    )

    assert result["abs_active"] is False
    assert result["wheel_lock"] is False


def test_throttle_with_rear_overspeed_sets_tc():
    speed = 100.0
    rear_speed = speed * TC_OVERSPEED_RATIO + 1.0

    result = calculate_wheel_physics(
        _frame(throttle=THROTTLE_THRESHOLD + 0.5, lr_speed=rear_speed, rr_speed=100.0)
    )

    assert result["tc_active"] is True
    assert result["abs_active"] is False
    assert result["wheel_lock"] is False


def test_throttle_rear_at_overspeed_threshold_does_not_set_tc():
    speed = 100.0
    rear_speed = speed * TC_OVERSPEED_RATIO

    result = calculate_wheel_physics(_frame(throttle=0.5, lr_speed=rear_speed, rr_speed=100.0))

    assert result["tc_active"] is False


def test_throttle_at_threshold_does_not_set_tc():
    result = calculate_wheel_physics(
        _frame(throttle=THROTTLE_THRESHOLD, lr_speed=200.0, rr_speed=200.0)
    )

    assert result["tc_active"] is False


def test_returned_dict_preserves_original_keys_and_values():
    data = _frame(
        speed=120.0,
        brake=0.2,
        throttle=0.0,
        rpm=6500,
        gear=4,
        lap_dist_pct=0.42,
        custom_field="keep-me",
    )

    result = calculate_wheel_physics(data)

    for key, value in data.items():
        assert key in result
        assert result[key] == value
    assert set(result) == set(data) | {"abs_active", "tc_active", "wheel_lock"}


def test_missing_fields_default_to_zero():
    result = calculate_wheel_physics({})

    assert result == {"abs_active": False, "tc_active": False, "wheel_lock": False}
