#pragma once

#include "f1/track.hpp"
#include "f1/weather.hpp"

#include <cstdint>
#include <cstddef>

namespace f1 {

struct VehicleConfig {
    double mass_kg = 798.0;
    double yaw_inertia_kg_m2 = 1200.0;
    double front_axle_m = 1.75;
    double rear_axle_m = 1.85;
    double front_stiffness_n_per_rad = 105000.0;
    double rear_stiffness_n_per_rad = 120000.0;
    double friction_coefficient = 1.65;
    double drag_area_m2 = 1.08;
    double downforce_area_m2 = 3.0;
    double air_density_kg_per_m3 = 1.225;
    double rolling_coefficient = 0.015;
    double max_drive_force_n = 13000.0;
    double max_wheel_power_w = 550000.0;
    double max_brake_force_n = 30000.0;
    double front_brake_fraction = 0.58;
    double max_steering_rad = 0.42;
    double sensor_range_m = TrackLimits::ray_range_m;
};

struct DriverInput {
    double throttle = 0.0;
    double brake = 0.0;
    double steering_rad = 0.0;
};

struct VehicleState {
    Vec2 position_m;
    double heading_rad = 0.0;
    double forward_mps = 0.0;
    double lateral_mps = 0.0;
    double yaw_rate_rad_s = 0.0;
};

struct AxleForces {
    // Force dans le plan du pneu et charge normale du modèle par essieu.
    Vec2 tyre_n;
    double normal_load_n = 0.0;
    double slip_angle_rad = 0.0;
};

struct VehicleForces {
    AxleForces front;
    AxleForces rear;
    Vec2 drag_body_n;
    Vec2 rolling_body_n;
    Vec2 gravity_body_n;
    Vec2 resultant_body_n;
    double drive_n = 0.0;
    double brake_n = 0.0;
    double downforce_n = 0.0;
    double yaw_moment_nm = 0.0;
};

struct RoadReading {
    double elevation_m = 0;
    Vec2 gradient;
};

enum class TrackBoundary { walls, runoff };

struct TerrainReading {
    double outside_m = 0;
    double grip_ratio = 1;
    double rolling_multiplier = 1;
};

struct VehicleDamage {
    double front_wing = 0;
    double suspension = 0;
    double powertrain = 0;
};

struct EnergyRecovery {
    double joules = 2.8e6;
    bool drs = false;
    bool deploying = false;
};

struct SimulationSnapshot {
    std::uint64_t tick = 0;
    double time_s = 0.0;
    VehicleState state;
    DriverInput input;
    VehicleForces forces;
    Vec2 acceleration_body_mps2;
    std::array<TrackRay, TrackLimits::ray_count> rays{};
    std::optional<TrackContact> contact;
    std::uint64_t collision_count = 0;
    std::uint64_t vehicle_contact_count = 0;
    std::optional<SurfaceReading> surface;
    TyreState tyre;
    double grip_ratio = 1;
    RoadReading road;
    TerrainReading terrain;
    VehicleDamage damage;
    EnergyRecovery energy;
    double wake = 0;
    double launch_spin = 0;
};

class SimulationEngine {
public:
    static constexpr std::size_t max_group_size = 20;
    static constexpr double step_s = 1.0 / 60.0;
    static constexpr double collision_radius_m = 2.5;

    explicit SimulationEngine(VehicleConfig config = {}, VehicleState initial_state = {});

    const VehicleConfig& config() const noexcept { return config_; }
    const SimulationSnapshot& snapshot() const noexcept { return snapshot_; }

    void reset(VehicleState initial_state = {});
    void set_track(TrackLimits limits, TrackBoundary boundary = TrackBoundary::walls);
    void set_barriers(TrackLimits barriers);
    void set_surface(std::optional<SurfaceReading> conditions);
    void set_road(RoadReading road);
    void set_compound(Compound compound);
    void set_tyre_condition(double temperature_c, double wear);
    void set_setup(double wing, double front_bias);
    void request_power_aids(bool drs, bool boost, bool launch = false);
    void repair_damage();
    std::array<double, 6> preview_grip(double water, double speed_mps) const;
    void step(DriverInput input);
    static void step_group(SimulationEngine* const* engines, const DriverInput* commands, std::size_t count);

private:
    TerrainReading terrain_at(Vec2 position) const;
    VehicleConfig config_;
    double wing_ = 1;
    bool drs_requested_ = false;
    bool boost_requested_ = false;
    bool launch_requested_ = false;
    SimulationSnapshot snapshot_;
    TrackLimits limits_;
    std::optional<TrackLimits> barriers_;
    const TrackLimits* collision_limits() const;
    std::array<TrackRay, TrackLimits::ray_count> sense(const VehicleState& state) const;
    TrackBoundary boundary_ = TrackBoundary::walls;
    std::optional<SurfaceReading> surface_;
    TyreModel tyre_;
    RoadReading road_;
};

} // namespace f1
