#include "f1/simulation.hpp"

#include <algorithm>
#include <cmath>
#include <initializer_list>
#include <limits>
#include <stdexcept>
#include <utility>

namespace f1 {
namespace {

constexpr double gravity_mps2 = 9.80665;
constexpr double two_pi = 6.28318530717958647692;
constexpr int substeps = 4;
constexpr double substep_s = SimulationEngine::step_s / substeps;
constexpr double low_speed_reference_mps = 5.0;

bool finite(std::initializer_list<double> values)
{
    return std::all_of(values.begin(), values.end(), [](double value) { return std::isfinite(value); });
}

bool finite_state(const VehicleState& state)
{
    return finite({state.position_m.x, state.position_m.y, state.heading_rad,
                   state.forward_mps, state.lateral_mps, state.yaw_rate_rad_s});
}

void validate_config(const VehicleConfig& config)
{
    const std::initializer_list<double> positive = {
        config.mass_kg, config.yaw_inertia_kg_m2, config.front_axle_m, config.rear_axle_m,
        config.front_stiffness_n_per_rad, config.rear_stiffness_n_per_rad, config.friction_coefficient,
    };
    const std::initializer_list<double> nonnegative = {
        config.drag_area_m2, config.downforce_area_m2, config.air_density_kg_per_m3, config.rolling_coefficient,
        config.max_drive_force_n, config.max_wheel_power_w, config.max_brake_force_n,
        config.front_brake_fraction, config.max_steering_rad,
    };
    if (!finite(positive) || !finite(nonnegative)
        || std::any_of(positive.begin(), positive.end(), [](double value) { return value <= 0.0; })
        || std::any_of(nonnegative.begin(), nonnegative.end(), [](double value) { return value < 0.0; })
        || config.front_brake_fraction > 1.0 || config.max_steering_rad >= two_pi / 4.0) {
        throw std::invalid_argument("Paramètres physiques du véhicule invalides.");
    }
}

DriverInput normalize_input(DriverInput input, double steering_limit)
{
    if (!finite({input.throttle, input.brake, input.steering_rad})) {
        throw std::invalid_argument("Les commandes doivent être finies.");
    }
    return {
        std::clamp(input.throttle, 0.0, 1.0),
        std::clamp(input.brake, 0.0, 1.0),
        std::clamp(input.steering_rad, -steering_limit, steering_limit),
    };
}

Vec2 rotate(Vec2 value, double angle)
{
    const double cosine = std::cos(angle);
    const double sine = std::sin(angle);
    return {cosine * value.x - sine * value.y, sine * value.x + cosine * value.y};
}

double grip_scale(Vec2 desired, double capacity_n)
{
    const double magnitude = std::hypot(desired.x, desired.y);
    return magnitude > capacity_n ? capacity_n / magnitude : 1.0;
}

VehicleForces evaluate(const VehicleConfig& config, const VehicleState& state, DriverInput input)
{
    const double u = state.forward_mps;
    const double v = state.lateral_mps;
    const double r = state.yaw_rate_rad_s;
    const double planar_speed = std::hypot(u, v);
    const double lf = config.front_axle_m;
    const double lr = config.rear_axle_m;
    const double normal_fraction_front = lr / (lf + lr);
    const double drag_factor = 0.5 * config.air_density_kg_per_m3 * config.drag_area_m2 * planar_speed;

    VehicleForces forces;
    forces.drag_body_n = {-drag_factor * u, -drag_factor * v};
    forces.downforce_n = 0.5 * config.air_density_kg_per_m3 * config.downforce_area_m2 * planar_speed * planar_speed;
    const double normal_total_n = config.mass_kg * gravity_mps2 + forces.downforce_n;
    forces.front.normal_load_n = normal_total_n * normal_fraction_front;
    forces.rear.normal_load_n = normal_total_n * (1.0 - normal_fraction_front);
    const double rolling_factor = config.rolling_coefficient * normal_total_n / std::max(1.0, planar_speed);
    forces.rolling_body_n = {-rolling_factor * u, -rolling_factor * v};

    const double safe_speed = std::max(u, low_speed_reference_mps);
    forces.front.slip_angle_rad = input.steering_rad * (u / safe_speed) - std::atan2(v + lf * r, safe_speed);
    forces.rear.slip_angle_rad = -std::atan2(v - lr * r, safe_speed);

    const double drive_request = input.brake > 0.0 ? 0.0 : input.throttle
        * std::min(config.max_drive_force_n, config.max_wheel_power_w / std::max(1.0, u));
    const double brake_request = std::min(input.brake * config.max_brake_force_n, config.mass_kg * u / substep_s);
    const double front_brake = brake_request * config.front_brake_fraction;
    const double rear_brake = brake_request - front_brake;
    const Vec2 front_request = {-front_brake, config.front_stiffness_n_per_rad * forces.front.slip_angle_rad};
    const Vec2 rear_request = {drive_request - rear_brake, config.rear_stiffness_n_per_rad * forces.rear.slip_angle_rad};
    const double front_scale = grip_scale(front_request, config.friction_coefficient * forces.front.normal_load_n);
    const double rear_scale = grip_scale(rear_request, config.friction_coefficient * forces.rear.normal_load_n);
    forces.front.tyre_n = {front_request.x * front_scale, front_request.y * front_scale};
    forces.rear.tyre_n = {rear_request.x * rear_scale, rear_request.y * rear_scale};
    forces.drive_n = drive_request * rear_scale;
    forces.brake_n = front_brake * front_scale + rear_brake * rear_scale;

    const Vec2 front_body_n = rotate(forces.front.tyre_n, input.steering_rad);
    forces.resultant_body_n = {
        front_body_n.x + forces.rear.tyre_n.x + forces.drag_body_n.x + forces.rolling_body_n.x,
        front_body_n.y + forces.rear.tyre_n.y + forces.drag_body_n.y + forces.rolling_body_n.y,
    };
    forces.yaw_moment_nm = lf * front_body_n.y - lr * forces.rear.tyre_n.y;
    return forces;
}

void integrate(VehicleState& state, const VehicleForces& forces, const VehicleConfig& config)
{
    const double previous_heading = state.heading_rad;
    const double u_dot = forces.resultant_body_n.x / config.mass_kg + state.yaw_rate_rad_s * state.lateral_mps;
    const double v_dot = forces.resultant_body_n.y / config.mass_kg - state.yaw_rate_rad_s * state.forward_mps;
    state.forward_mps = std::max(state.forward_mps + substep_s * u_dot, 0.0);
    state.lateral_mps += substep_s * v_dot;
    state.yaw_rate_rad_s += substep_s * forces.yaw_moment_nm / config.yaw_inertia_kg_m2;
    const double yaw_step = substep_s * state.yaw_rate_rad_s;
    state.heading_rad = std::remainder(previous_heading + yaw_step, two_pi);
    const Vec2 world_velocity = rotate({state.forward_mps, state.lateral_mps}, previous_heading + 0.5 * yaw_step);
    state.position_m.x += substep_s * world_velocity.x;
    state.position_m.y += substep_s * world_velocity.y;
}

SimulationSnapshot sample(
    std::uint64_t tick, VehicleState state, DriverInput input, const VehicleConfig& config
)
{
    const VehicleForces forces = evaluate(config, state, input);
    const Vec2 acceleration = {
        forces.resultant_body_n.x / config.mass_kg, forces.resultant_body_n.y / config.mass_kg,
    };
    if (!finite_state(state) || !finite({forces.resultant_body_n.x, forces.resultant_body_n.y,
                                        forces.yaw_moment_nm, forces.downforce_n,
                                        acceleration.x, acceleration.y})) {
        throw std::overflow_error("État ou forces hors de la plage numérique du modèle.");
    }
    return {
        tick, static_cast<double>(tick) * SimulationEngine::step_s, state, input, forces, acceleration, {}, {}, 0,
    };
}

} // namespace

SimulationEngine::SimulationEngine(VehicleConfig config, VehicleState initial_state)
    : config_(config)
{
    validate_config(config_);
    reset(initial_state);
}

void SimulationEngine::reset(VehicleState initial_state)
{
    if (!finite_state(initial_state) || initial_state.forward_mps < 0.0) {
        throw std::invalid_argument("L’état initial doit être fini et en marche avant.");
    }
    initial_state.heading_rad = std::remainder(initial_state.heading_rad, two_pi);
    snapshot_ = sample(0, initial_state, {}, config_);
    snapshot_.rays = limits_.sense(initial_state.position_m, initial_state.heading_rad);
}

void SimulationEngine::set_track(TrackLimits limits)
{
    limits_ = std::move(limits);
    const auto& state = snapshot_.state;
    snapshot_.rays = limits_.sense(state.position_m, state.heading_rad);
    snapshot_.contact.reset();
    snapshot_.collision_count = 0;
}

void SimulationEngine::step(DriverInput input)
{
    input = normalize_input(input, config_.max_steering_rad);
    if (snapshot_.tick == std::numeric_limits<std::uint64_t>::max()) {
        throw std::overflow_error("Compteur de pas épuisé.");
    }
    auto state = snapshot_.state;
    std::optional<TrackContact> contact;
    for (int index = 0; index < substeps; ++index) {
        const auto previous = state;
        integrate(state, evaluate(config_, state, input), config_);
        contact = limits_.contact(previous.position_m, state.position_m, collision_radius_m);
        if (contact) {
            const auto velocity = rotate({state.forward_mps, state.lateral_mps}, state.heading_rad);
            contact->impulse_ns = {-config_.mass_kg * velocity.x, -config_.mass_kg * velocity.y};
            state = {previous.position_m, previous.heading_rad, 0.0, 0.0, 0.0};
            break;
        }
    }
    auto next = sample(snapshot_.tick + 1, state, input, config_);
    next.rays = limits_.sense(state.position_m, state.heading_rad);
    next.contact = contact;
    next.collision_count = snapshot_.collision_count + static_cast<unsigned int>(contact.has_value());
    snapshot_ = next;
}

} // namespace f1
