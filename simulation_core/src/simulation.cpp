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
        config.front_brake_fraction, config.max_steering_rad, config.sensor_range_m,
    };
    if (!finite(positive) || !finite(nonnegative)
        || std::any_of(positive.begin(), positive.end(), [](double value) { return value <= 0.0; })
        || std::any_of(nonnegative.begin(), nonnegative.end(), [](double value) { return value < 0.0; })
        || config.front_brake_fraction > 1.0 || config.max_steering_rad >= two_pi / 4.0
        || config.sensor_range_m < 1 || config.sensor_range_m > TrackLimits::ray_range_m) {
        throw std::invalid_argument("Paramètres physiques du véhicule invalides.");
    }
}

DriverInput normalize_input(DriverInput input, double steering_limit)
{
    if (!finite({input.throttle, input.brake, input.steering_rad})) {
        throw std::invalid_argument("Les commandes doivent être finies.");
    }
    return {
        std::clamp(input.throttle, -0.35, 1.0),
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

VehicleForces evaluate(const VehicleConfig& config, const VehicleState& state, DriverInput input,
                       double grip, bool evolving_tyres, const RoadReading& road, const TerrainReading& terrain,
                       const VehicleDamage& damage)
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
    const double clean_downforce = 0.5 * config.air_density_kg_per_m3 * config.downforce_area_m2 * planar_speed * planar_speed;
    const double front_loss = std::min(0.38, 0.8 * normal_fraction_front) * damage.front_wing * clean_downforce;
    forces.downforce_n = clean_downforce - front_loss;
    const double normal_gravity = config.mass_kg * gravity_mps2 / std::hypot(1.0, std::hypot(road.gradient.x, road.gradient.y));
    const double normal_total_n = normal_gravity + forces.downforce_n;
    forces.gravity_body_n = rotate({-normal_gravity * road.gradient.x, -normal_gravity * road.gradient.y}, -state.heading_rad);
    forces.front.normal_load_n = (normal_gravity + clean_downforce) * normal_fraction_front - front_loss;
    forces.rear.normal_load_n = (normal_gravity + clean_downforce) * (1.0 - normal_fraction_front);
    const double rolling_factor = config.rolling_coefficient * terrain.rolling_multiplier * normal_total_n / std::max(1.0, planar_speed);
    forces.rolling_body_n = {-rolling_factor * u, -rolling_factor * v};

    const double safe_speed = std::max(std::abs(u), low_speed_reference_mps);
    forces.front.slip_angle_rad = input.steering_rad * (u / safe_speed) - std::atan2(v + lf * r, safe_speed);
    forces.rear.slip_angle_rad = -std::atan2(v - lr * r, safe_speed);

    const double drive_request = input.brake > 0.0 ? 0.0 : input.throttle * (1.0 - 0.68 * damage.powertrain)
        * std::min(config.max_drive_force_n, config.max_wheel_power_w / std::max(1.0, std::abs(u)))
        * (input.throttle < 0.0 ? std::clamp((6.0 + u) / 2.0, 0.0, 1.0) : 1.0);
    const double direction = u < 0.0 ? -1.0 : 1.0;
    const double brake_request = std::min(input.brake * config.max_brake_force_n,
        config.mass_kg * std::abs(u) / substep_s + std::max(0.0, direction * forces.gravity_body_n.x));
    const double front_brake = brake_request * config.front_brake_fraction;
    const double rear_brake = brake_request - front_brake;
    const double hold_lateral = std::min(1.0, input.brake) * std::clamp(1 - 3 * planar_speed, 0.0, 1.0) * forces.gravity_body_n.y;
    const Vec2 front_request = {-direction * front_brake, config.front_stiffness_n_per_rad * forces.front.slip_angle_rad - normal_fraction_front * hold_lateral};
    const Vec2 rear_request = {drive_request - direction * rear_brake, config.rear_stiffness_n_per_rad * forces.rear.slip_angle_rad
        - (1 - normal_fraction_front) * hold_lateral};
    const double load_factor = evolving_tyres
        ? std::max(0.83, 1 - 0.045 * forces.downforce_n / (config.mass_kg * gravity_mps2)) : 1.0;
    const double friction = config.friction_coefficient * grip * load_factor * terrain.grip_ratio * (1.0 - 0.42 * damage.suspension);
    const double front_scale = grip_scale(front_request, friction * forces.front.normal_load_n);
    const double rear_scale = grip_scale(rear_request, friction * forces.rear.normal_load_n);
    forces.front.tyre_n = {front_request.x * front_scale, front_request.y * front_scale};
    forces.rear.tyre_n = {rear_request.x * rear_scale, rear_request.y * rear_scale};
    forces.drive_n = drive_request * rear_scale;
    forces.brake_n = front_brake * front_scale + rear_brake * rear_scale;

    const Vec2 front_body_n = rotate(forces.front.tyre_n, input.steering_rad);
    forces.resultant_body_n = {
        front_body_n.x + forces.rear.tyre_n.x + forces.drag_body_n.x + forces.rolling_body_n.x + forces.gravity_body_n.x,
        front_body_n.y + forces.rear.tyre_n.y + forces.drag_body_n.y + forces.rolling_body_n.y + forces.gravity_body_n.y,
    };
    forces.yaw_moment_nm = lf * front_body_n.y - lr * forces.rear.tyre_n.y;
    return forces;
}

void integrate(VehicleState& state, const VehicleForces& forces, const VehicleConfig& config, DriverInput input)
{
    const double previous_heading = state.heading_rad;
    const double u_dot = forces.resultant_body_n.x / config.mass_kg + state.yaw_rate_rad_s * state.lateral_mps;
    const double v_dot = forces.resultant_body_n.y / config.mass_kg - state.yaw_rate_rad_s * state.forward_mps;
    const double forward = state.forward_mps + substep_s * u_dot;
    state.forward_mps = input.throttle < 0.0 || state.forward_mps < 0.0 ? forward : std::max(forward, 0.0);
    state.lateral_mps += substep_s * v_dot;
    state.yaw_rate_rad_s += substep_s * forces.yaw_moment_nm / config.yaw_inertia_kg_m2;
    const double yaw_step = substep_s * state.yaw_rate_rad_s;
    state.heading_rad = std::remainder(previous_heading + yaw_step, two_pi);
    const Vec2 world_velocity = rotate({state.forward_mps, state.lateral_mps}, previous_heading + 0.5 * yaw_step);
    state.position_m.x += substep_s * world_velocity.x;
    state.position_m.y += substep_s * world_velocity.y;
}

SimulationSnapshot sample(
    std::uint64_t tick, VehicleState state, DriverInput input, const VehicleConfig& config,
    const TyreModel& tyre, const std::optional<SurfaceReading>& surface, const RoadReading& road, const TerrainReading& terrain,
    const VehicleDamage& damage
)
{
    const double grip = surface ? tyre.grip(*surface, std::abs(state.forward_mps)) : 1.0;
    const VehicleForces forces = evaluate(config, state, input, grip, surface.has_value(), road, terrain, damage);
    const Vec2 acceleration = {
        forces.resultant_body_n.x / config.mass_kg, forces.resultant_body_n.y / config.mass_kg,
    };
    if (!finite_state(state) || !finite({forces.resultant_body_n.x, forces.resultant_body_n.y,
                                        forces.yaw_moment_nm, forces.downforce_n,
                                        acceleration.x, acceleration.y})) {
        throw std::overflow_error("État ou forces hors de la plage numérique du modèle.");
    }
    return {
        tick, static_cast<double>(tick) * SimulationEngine::step_s, state, input, forces, acceleration,
        {}, {}, 0, 0, surface, tyre.state(), grip, road, terrain, damage,
    };
}

constexpr double car_half_length = 1.48;
constexpr double car_disc_radius = 1.07;

Vec2 add(Vec2 a, Vec2 b) { return {a.x + b.x, a.y + b.y}; }
Vec2 scaled(Vec2 v, double factor) { return {v.x * factor, v.y * factor}; }
double dot(Vec2 a, Vec2 b) { return a.x * b.x + a.y * b.y; }
Vec2 velocity(const VehicleState& state) { return rotate({state.forward_mps, state.lateral_mps}, state.heading_rad); }

double wake_from(const VehicleState& follower, const VehicleState& leader)
{
    if (leader.forward_mps < 17 || follower.forward_mps < 12
        || std::cos(follower.heading_rad - leader.heading_rad) < 0.88) return 0;
    const auto offset = rotate({leader.position_m.x - follower.position_m.x, leader.position_m.y - follower.position_m.y},
                               -leader.heading_rad);
    if (offset.x <= 3 || offset.x >= 65) return 0;
    const double side = std::clamp(1 - std::abs(offset.y) / (2.4 + 0.034 * offset.x), 0.0, 1.0);
    const double length = std::clamp((65 - offset.x) / 51, 0.0, 1.0);
    return length * side * side * std::clamp((leader.forward_mps - 17) / 14, 0.0, 1.0);
}

VehicleDamage impact_damage(VehicleDamage damage, const TrackContact& contact, double heading, double mass)
{
    const double delta_v = std::abs(dot(contact.impulse_ns, contact.normal)) / mass;
    const double severity = std::clamp((delta_v - 2.5) / 17.0, 0.0, 1.0);
    const double along = std::clamp(dot(contact.normal, rotate({1, 0}, heading)), -1.0, 1.0);
    const double front = std::clamp(-along, 0.0, 1.0);
    const double rear = std::clamp(along, 0.0, 1.0);
    const double side = 1.0 - std::abs(along);
    damage.front_wing = std::min(1.0, damage.front_wing + severity * (0.22 + 0.68 * front));
    damage.suspension = std::min(1.0, damage.suspension + severity * (0.36 + 0.36 * side));
    damage.powertrain = std::min(1.0, damage.powertrain + severity * severity * (0.19 + 0.61 * rear));
    return damage;
}
Vec2 disc(const VehicleState& state, double end)
{
    return add(state.position_m, rotate({end * car_half_length, 0}, state.heading_rad));
}

struct PairContact {
    Vec2 point;
    Vec2 normal;
    double penetration = 0;
};

PairContact car_contact(const VehicleState& a, const VehicleState& b)
{
    const auto delta = add(a.position_m, scaled(b.position_m, -1));
    constexpr double diameter = 2 * car_disc_radius;
    constexpr double span = 2 * car_half_length + diameter;
    if (dot(delta, delta) >= span * span) return {};
    PairContact contact;
    for (double front : {-1.0, 1.0}) {
        const auto pa = disc(a, front);
        for (double other_front : {-1.0, 1.0}) {
            const auto pb = disc(b, other_front);
            const auto separation = add(pa, scaled(pb, -1));
            const double distance = std::hypot(separation.x, separation.y);
            const double overlap = diameter - distance;
            if (overlap <= contact.penetration) continue;
            const Vec2 normal = distance > 1e-8 ? scaled(separation, 1 / distance) : rotate({0, 1}, a.heading_rad);
            contact = {scaled(add(pa, pb), 0.5), normal, overlap};
        }
    }
    return contact;
}

void apply_impulse(VehicleState& state, Vec2 world_impulse, const VehicleConfig& config)
{
    const auto shift = rotate(scaled(world_impulse, 1 / config.mass_kg), -state.heading_rad);
    state.forward_mps = std::max(0.0, state.forward_mps + shift.x);
    state.lateral_mps += shift.y;
}

void sense_cars(SimulationSnapshot& sample, const VehicleState& target, int opponent)
{
    const auto origin = sample.state.position_m;
    for (auto& ray : sample.rays) {
        const auto direction = rotate({1, 0}, ray.angle_rad + sample.state.heading_rad);
        for (double end : {-1.0, 1.0}) {
            const auto relative = add(disc(target, end), scaled(origin, -1));
            const double along = dot(relative, direction);
            if (along < 0 || along > ray.distance_m + car_disc_radius) continue;
            const double half_chord_squared = car_disc_radius * car_disc_radius - dot(relative, relative) + along * along;
            if (half_chord_squared < 0) continue;
            const double range = std::max(0.0, along - std::sqrt(half_chord_squared));
            if (range >= ray.distance_m) continue;
            ray.distance_m = range;
            ray.hit = true;
            ray.opponent = opponent;
        }
    }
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
    drs_requested_ = boost_requested_ = launch_requested_ = false;
    tyre_.reset(tyre_.state().compound);
    snapshot_ = sample(0, initial_state, {}, config_, tyre_, surface_, road_, terrain_at(initial_state.position_m), {});
    snapshot_.rays = sense(initial_state);
}

TerrainReading SimulationEngine::terrain_at(Vec2 position) const
{
    if (boundary_ == TrackBoundary::walls) return {};
    const double distance = limits_.outside_distance(position);
    const auto smooth = [](double value) {
        const double t = std::clamp(value, 0.0, 1.0);
        return t * t * (3.0 - 2.0 * t);
    };
    const double apron = smooth(distance / 1.5);
    const double loose = smooth((distance - 2.0) / 4.0);
    return {distance, 1.0 - 0.10 * apron - 0.38 * loose, 1.0 + 0.30 * apron + 4.70 * loose};
}

void SimulationEngine::set_track(TrackLimits limits, TrackBoundary boundary)
{
    limits_ = std::move(limits);
    boundary_ = boundary;
    const auto& state = snapshot_.state;
    snapshot_.terrain = terrain_at(state.position_m);
    snapshot_.rays = sense(state);
    snapshot_.contact.reset();
}

void SimulationEngine::set_barriers(TrackLimits barriers)
{
    barriers_ = std::move(barriers);
    snapshot_.rays = sense(snapshot_.state);
}

const TrackLimits* SimulationEngine::collision_limits() const
{
    if (boundary_ == TrackBoundary::walls) return &limits_;
    return barriers_ ? &*barriers_ : nullptr;
}

std::array<TrackRay, TrackLimits::ray_count> SimulationEngine::sense(const VehicleState& state) const
{
    const auto* limits = collision_limits();
    return (limits ? *limits : limits_).sense(state.position_m, state.heading_rad, config_.sensor_range_m);
}

void SimulationEngine::set_surface(std::optional<SurfaceReading> conditions)
{
    if (conditions && (!finite({conditions->track_c, conditions->water, conditions->rain})
        || conditions->water < 0 || conditions->water > 1 || conditions->rain < 0 || conditions->rain > 1)) {
        throw std::invalid_argument("Conditions de piste invalides.");
    }
    surface_ = conditions;
    if (snapshot_.tick == 0) {
        snapshot_.surface = surface_;
        snapshot_.grip_ratio = surface_ ? tyre_.grip(*surface_, std::abs(snapshot_.state.forward_mps)) : 1.0;
    }
}

void SimulationEngine::set_compound(Compound compound)
{
    tyre_.reset(compound);
}

void SimulationEngine::set_tyre_condition(double temperature_c, double wear)
{
    if (snapshot_.tick != 0) throw std::invalid_argument("État initial des gommes seulement.");
    tyre_.set_condition(temperature_c, wear);
    snapshot_.tyre = tyre_.state();
    if (surface_) snapshot_.grip_ratio = tyre_.grip(*surface_, std::abs(snapshot_.state.forward_mps));
}

void SimulationEngine::set_setup(double wing, double front_bias)
{
    if (snapshot_.tick != 0 || !(wing >= 0.84 && wing <= 1.16) || !(front_bias >= 0.50 && front_bias <= 0.68)) {
        throw std::invalid_argument("Réglage de monoplace invalide.");
    }
    wing_ = wing;
    config_.front_brake_fraction = front_bias;
}

void SimulationEngine::request_power_aids(bool drs, bool boost, bool launch)
{
    drs_requested_ = drs;
    boost_requested_ = boost;
    launch_requested_ = launch;
}

void SimulationEngine::repair_damage()
{
    if (std::hypot(snapshot_.state.forward_mps, snapshot_.state.lateral_mps) > 0.56) {
        throw std::invalid_argument("Réparation à l’arrêt uniquement.");
    }
    snapshot_.damage = {};
}

void SimulationEngine::set_road(RoadReading road)
{
    if (!finite({road.elevation_m, road.gradient.x, road.gradient.y}) || std::hypot(road.gradient.x, road.gradient.y) > 1) {
        throw std::invalid_argument("Profil altimétrique invalide.");
    }
    road_ = road;
    if (snapshot_.tick == 0) snapshot_.road = road;
}

std::array<double, 6> SimulationEngine::preview_grip(double water, double speed_mps) const
{
    SurfaceReading reading;
    reading.water = std::clamp(water, 0.0, 1.0);
    std::array<double, 6> result{};
    result[0] = tyre_.grip(reading, speed_mps);
    for (std::size_t i = 1; i < result.size(); ++i) {
        TyreModel fresh;
        fresh.reset(static_cast<Compound>(i - 1));
        result[i] = fresh.grip(reading, speed_mps);
    }
    return result;
}

void SimulationEngine::step(DriverInput input)
{
    auto* engine = this;
    step_group(&engine, &input, 1);
}

void SimulationEngine::step_group(SimulationEngine* const* engines, const DriverInput* commands, std::size_t count)
{
    if (count == 0 || count > max_group_size || !engines[0]) throw std::invalid_argument("Grille de course invalide.");
    const auto tick = engines[0]->snapshot_.tick;
    if (tick == std::numeric_limits<std::uint64_t>::max()) {
        throw std::overflow_error("Compteur de pas épuisé.");
    }
    std::array<VehicleState, max_group_size> states{};
    std::array<DriverInput, max_group_size> inputs{};
    std::array<VehicleConfig, max_group_size> configurations{};
    std::array<EnergyRecovery, max_group_size> energy{};
    std::array<double, max_group_size> wake{};
    std::array<double, max_group_size> launch_spin{};
    std::array<std::optional<TrackContact>, max_group_size> contacts{};
    std::array<bool, max_group_size> wall{};
    std::array<bool, max_group_size> touched_car{};
    for (std::size_t i = 0; i < count; ++i) {
        if (!engines[i] || engines[i]->snapshot_.tick != tick || std::find(engines, engines + i, engines[i]) != engines + i) {
            throw std::invalid_argument("Monoplaces désynchronisées.");
        }
        states[i] = engines[i]->snapshot_.state;
        inputs[i] = normalize_input(commands[i], engines[i]->config_.max_steering_rad);
        const auto& engine = *engines[i];
        auto& config = configurations[i];
        config = engine.config_;
        config.downforce_area_m2 *= engine.wing_;
        config.drag_area_m2 *= 1 + 0.36 * (engine.wing_ - 1);
        const auto& input = inputs[i];
        const double forward = states[i].forward_mps;
        if (engine.launch_requested_ && input.brake == 0 && forward >= 0) {
            const double grip = engine.surface_ ? engine.tyre_.grip(*engine.surface_, forward) : 1.0;
            launch_spin[i] = std::clamp((input.throttle - 0.75) / 0.25, 0.0, 1.0)
                * std::clamp((18 - forward) / 18, 0.0, 1.0) * std::clamp(1.36 - grip, 0.20, 1.0);
            config.max_drive_force_n *= 1 - 0.48 * launch_spin[i];
        }
        auto& recovery = energy[i];
        recovery = engine.snapshot_.energy;
        recovery.drs = engine.drs_requested_ && forward >= 24 && input.brake == 0 && input.throttle > 0.2
            && (!engine.surface_ || (engine.surface_->rain < 0.05 && engine.surface_->water < 0.25));
        if (recovery.drs) {
            config.drag_area_m2 *= 0.79;
            config.downforce_area_m2 *= 0.88;
        }
        const double boost_w = std::min(105000.0, recovery.joules / step_s);
        recovery.deploying = engine.boost_requested_ && forward >= 7 && input.brake == 0 && input.throttle > 0.45 && boost_w > 1;
        if (recovery.deploying) {
            config.max_wheel_power_w += boost_w;
            recovery.joules -= boost_w * step_s;
        } else if (forward > 9 && input.brake > 0) {
            recovery.joules = std::min(4e6, recovery.joules + 75000 * input.brake * step_s);
        }
    }
    for (std::size_t i = 0; i < count; ++i) {
        if (engines[i]->boundary_ != TrackBoundary::runoff) continue;
        for (std::size_t j = 0; j < count; ++j) {
            if (i != j && engines[j]->boundary_ == TrackBoundary::runoff) wake[i] = std::max(wake[i], wake_from(states[i], states[j]));
        }
        configurations[i].drag_area_m2 *= 1 - 0.17 * wake[i];
        configurations[i].downforce_area_m2 *= 1 - 0.13 * wake[i];
    }
    for (int index = 0; index < substeps; ++index) {
        for (std::size_t i = 0; i < count; ++i) {
            auto& engine = *engines[i];
            auto& state = states[i];
            if (wall[i]) continue;
            const auto previous = state;
            const double grip = engine.surface_ ? engine.tyre_.grip(*engine.surface_, std::abs(state.forward_mps)) : 1.0;
            const auto terrain = engine.terrain_at(state.position_m);
            integrate(state, evaluate(configurations[i], state, inputs[i], grip, engine.surface_.has_value(), engine.road_,
                      terrain, engine.snapshot_.damage), configurations[i], inputs[i]);
            const auto* limits = engine.collision_limits();
            if (!limits) continue;
            auto hit = limits->contact(previous.position_m, state.position_m, collision_radius_m);
            if (hit) {
                const auto entry = velocity(state);
                const double normal_speed = dot(entry, hit->normal);
                const auto tangent = add(entry, scaled(hit->normal, -normal_speed));
                const auto exit = std::hypot(tangent.x, tangent.y) < 0.05 ? Vec2{} : scaled(tangent, 0.72);
                const auto body = rotate(exit, -previous.heading_rad);
                hit->impulse_ns = scaled(add(exit, scaled(entry, -1.0)), engine.config_.mass_kg);
                const auto separated = add(previous.position_m, scaled(hit->normal, 0.065));
                const auto position = limits->contact(previous.position_m, separated, collision_radius_m)
                    ? previous.position_m : separated;
                state = {position, previous.heading_rad, body.x, body.y, 0.0};
                contacts[i] = hit;
                wall[i] = true;
            }
        }
        for (std::size_t i = 0; i < count; ++i) {
            for (std::size_t j = i + 1; j < count; ++j) {
                auto& a = states[i];
                auto& b = states[j];
                const auto hit = car_contact(a, b);
                if (hit.penetration <= 0) continue;
                const double inv_a = wall[i] ? 0.0 : 1 / engines[i]->config_.mass_kg;
                const double inv_b = wall[j] ? 0.0 : 1 / engines[j]->config_.mass_kg;
                if (inv_a + inv_b == 0) continue;
                const double closing = dot(add(velocity(a), scaled(velocity(b), -1)), hit.normal);
                const double impulse = std::max(0.0, -1.1 * closing / (inv_a + inv_b));
                for (const auto car : {i, j}) {
                    touched_car[car] = true;
                    const bool first = car == i;
                    auto& state = states[car];
                    auto& engine = *engines[car];
                    const double inverse = first ? inv_a : inv_b;
                    const auto normal = scaled(hit.normal, first ? 1 : -1);
                    const auto kick = scaled(normal, impulse);
                    if (!wall[car]) {
                        const auto next = add(state.position_m, scaled(normal, hit.penetration * inverse / (inv_a + inv_b)));
                        const auto* limits = engine.collision_limits();
                        if (!limits || !limits->contact(state.position_m, next, collision_radius_m)) state.position_m = next;
                        apply_impulse(state, kick, engine.config_);
                    }
                    if (!contacts[car] || std::hypot(contacts[car]->impulse_ns.x, contacts[car]->impulse_ns.y) < impulse) {
                        contacts[car] = TrackContact{hit.point, normal, hit.penetration, kick, static_cast<int>(first ? j : i)};
                    }
                }
            }
        }
    }
    std::array<SimulationSnapshot, max_group_size> next{};
    std::array<TyreModel, max_group_size> tyres{};
    for (std::size_t i = 0; i < count; ++i) {
        auto& engine = *engines[i];
        const auto& state = states[i];
        const auto terrain = engine.terrain_at(state.position_m);
        const auto damage = contacts[i] ? impact_damage(engine.snapshot_.damage, *contacts[i], state.heading_rad, engine.config_.mass_kg)
            : engine.snapshot_.damage;
        tyres[i] = engine.tyre_;
        if (engine.surface_) {
            const auto displacement = add(state.position_m, scaled(engine.snapshot_.state.position_m, -1));
            const double speed = std::abs(state.forward_mps);
            const double grip = tyres[i].grip(*engine.surface_, speed);
            const auto forces = evaluate(configurations[i], state, inputs[i], grip, true, engine.road_, terrain, damage);
            const double slip = std::max(std::abs(forces.front.slip_angle_rad), std::abs(forces.rear.slip_angle_rad));
            tyres[i].step(*engine.surface_, std::hypot(displacement.x, displacement.y), speed, slip,
                         std::max(std::abs(inputs[i].throttle), inputs[i].brake));
        }
        next[i] = sample(tick + 1, state, inputs[i], configurations[i], tyres[i], engine.surface_, engine.road_, terrain, damage);
        next[i].energy = energy[i];
        next[i].wake = wake[i];
        next[i].launch_spin = launch_spin[i];
        next[i].rays = engine.sense(state);
        for (std::size_t j = 0; j < count; ++j) {
            if (i != j) sense_cars(next[i], states[j], static_cast<int>(j));
        }
        next[i].contact = contacts[i];
        next[i].collision_count = engine.snapshot_.collision_count + static_cast<unsigned int>(contacts[i].has_value());
        next[i].vehicle_contact_count = engine.snapshot_.vehicle_contact_count + static_cast<unsigned int>(touched_car[i]);
    }
    for (std::size_t i = 0; i < count; ++i) {
        engines[i]->snapshot_ = next[i];
        engines[i]->tyre_ = tyres[i];
    }
}

} // namespace f1
