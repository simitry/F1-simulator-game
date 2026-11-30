#include "f1/simulation.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <utility>
#include <vector>

namespace {

constexpr int abi_version = 14;
constexpr auto max_group_size = f1::SimulationEngine::max_group_size;
constexpr std::size_t ray_offset = 37;
constexpr std::size_t race_offset = ray_offset + 3 * f1::TrackLimits::ray_count;
constexpr std::size_t tyre_offset = race_offset + 2 + f1::TrackLimits::ray_count;
constexpr std::size_t snapshot_size = tyre_offset + 25;

f1::VehicleState pose(double x, double y, double heading)
{
    return {{x, y}, heading, 0.0, 0.0, 0.0};
}

struct Context {
    f1::SimulationEngine engine;
    std::array<double, snapshot_size> values{};
    std::vector<double> track_points;
    std::size_t left_count = 0;
    std::array<double, 3 * max_group_size> commands{};
    std::array<double, 6> grip_preview{};
    std::array<Context*, max_group_size> group{};
};

struct WeatherContext {
    f1::WeatherAgent agent;
    std::vector<double> snapshot;
    std::vector<double> records;
    std::array<int, max_group_size> cells{};
};

} // namespace

extern "C" {

int f1_abi_version() { return abi_version; }
int f1_snapshot_size() { return static_cast<int>(snapshot_size); }

Context* f1_create(double x, double y, double heading)
{
    try {
        return new Context{f1::SimulationEngine({}, pose(x, y, heading)), {}, {}, 0};
    } catch (...) {
        return nullptr;
    }
}

Context* f1_create_experiment(double x, double y, double heading, double speed, double mass, double power,
                              double grip, double sensor_range)
{
    try {
        f1::VehicleConfig config;
        config.mass_kg = mass;
        config.max_wheel_power_w = power;
        config.friction_coefficient *= grip;
        config.sensor_range_m = sensor_range;
        return new Context{f1::SimulationEngine(config, {{x, y}, heading, speed}), {}, {}, 0};
    } catch (...) {
        return nullptr;
    }
}

void f1_destroy(Context* context) { delete context; }

double* f1_track_buffer(Context* context, unsigned int left, unsigned int right)
{
    if (!context || left < 4 || right < 4 || left > 100000 || right > 100000) return nullptr;
    try {
        context->track_points.resize(2 * (left + right));
        context->left_count = left;
        return context->track_points.data();
    } catch (...) {
        return nullptr;
    }
}

int f1_set_track(Context* context, int layout)
{
    if (!context || context->track_points.empty() || layout < 0 || layout > 3) return 0;
    try {
        const auto count = context->track_points.size() / 2;
        std::vector<f1::Vec2> left;
        std::vector<f1::Vec2> right;
        left.reserve(context->left_count);
        right.reserve(count - context->left_count);
        for (std::size_t index = 0; index < count; ++index) {
            auto& border = index < context->left_count ? left : right;
            border.push_back({context->track_points[2 * index], context->track_points[2 * index + 1]});
        }
        context->engine.set_track(f1::TrackLimits(left, right, layout != 1, layout == 3),
            layout >= 2 ? f1::TrackBoundary::runoff : f1::TrackBoundary::walls);
        std::vector<double>().swap(context->track_points);
        return 1;
    } catch (...) {
        return 0;
    }
}

double* f1_barrier_buffer(Context* context, unsigned int count)
{
    if (!context || count == 0 || count > 200000) return nullptr;
    try {
        context->track_points.resize(4 * count);
        context->left_count = 0;
        return context->track_points.data();
    } catch (...) {
        return nullptr;
    }
}

int f1_set_barriers(Context* context)
{
    if (!context || context->left_count != 0 || context->track_points.empty()) return 0;
    try {
        std::vector<std::array<f1::Vec2, 2>> segments;
        const auto& points = context->track_points;
        segments.reserve(points.size() / 4);
        for (std::size_t i = 0; i < points.size(); i += 4) {
            segments.push_back({f1::Vec2{points[i], points[i + 1]}, f1::Vec2{points[i + 2], points[i + 3]}});
        }
        context->engine.set_barriers(f1::TrackLimits(segments));
        std::vector<double>().swap(context->track_points);
        return 1;
    } catch (...) {
        return 0;
    }
}

const double* f1_tyre_grips(Context* car, double water, double speed)
{
    if (!car || !std::isfinite(water) || !std::isfinite(speed)) return nullptr;
    car->grip_preview = car->engine.preview_grip(water, speed);
    return car->grip_preview.data();
}

int f1_set_road(Context* car, double elevation, double grade_x, double grade_y)
{
    if (!car) return 0;
    try {
        car->engine.set_road({elevation, {grade_x, grade_y}});
        return 1;
    } catch (...) {
        return 0;
    }
}

int f1_reset(Context* context, double x, double y, double heading)
{
    if (!context) return 0;
    try {
        context->engine.reset(pose(x, y, heading));
        return 1;
    } catch (...) {
        return 0;
    }
}

int f1_step(Context* context, double throttle, double brake, double steering)
{
    if (!context) return 0;
    try {
        context->engine.step({throttle, brake, steering});
        return 1;
    } catch (...) {
        return 0;
    }
}

double* f1_group_commands(Context* first) { return first ? first->commands.data() : nullptr; }

int f1_group_step(Context* first, Context* second, Context* third, Context* fourth)
{
    if (!first || !second || (!third && fourth)) return 0;
    try {
        f1::SimulationEngine* engines[] = {&first->engine, &second->engine,
            third ? &third->engine : nullptr, fourth ? &fourth->engine : nullptr};
        const std::size_t count = fourth ? 4 : third ? 3 : 2;
        std::array<f1::DriverInput, 4> inputs{};
        for (std::size_t i = 0; i < count; ++i) {
            inputs[i] = {first->commands[3 * i], first->commands[3 * i + 1], first->commands[3 * i + 2]};
        }
        f1::SimulationEngine::step_group(engines, inputs.data(), count);
        return 1;
    } catch (...) {
        return 0;
    }
}

Context** f1_group_handles(Context* first) { return first ? first->group.data() : nullptr; }

int f1_grid_step(Context* first, std::size_t count)
{
    if (!first || count < 2 || count > max_group_size || first->group[0] != first) return 0;
    try {
        std::array<f1::SimulationEngine*, max_group_size> engines{};
        std::array<f1::DriverInput, max_group_size> inputs{};
        for (std::size_t i = 0; i < count; ++i) {
            if (!first->group[i]) return 0;
            engines[i] = &first->group[i]->engine;
            inputs[i] = {first->commands[3 * i], first->commands[3 * i + 1], first->commands[3 * i + 2]};
        }
        f1::SimulationEngine::step_group(engines.data(), inputs.data(), count);
        return 1;
    } catch (...) {
        return 0;
    }
}

WeatherContext* f1_weather_create(int cells, int mode, std::uint32_t seed, double rain)
{
    try {
        return new WeatherContext{f1::WeatherAgent(cells, static_cast<f1::WeatherMode>(mode), seed, rain),
                                  std::vector<double>(8 + 3 * static_cast<std::size_t>(cells)), {}};
    } catch (...) {
        return nullptr;
    }
}

void f1_weather_destroy(WeatherContext* weather) { delete weather; }

int f1_weather_experiment(WeatherContext* weather, double humidity, double rain, double delay)
{
    if (!weather) return 0;
    try {
        weather->agent.set_experiment(humidity, rain, delay);
        return 1;
    } catch (...) {
        return 0;
    }
}

double* f1_weather_records(WeatherContext* weather, int count)
{
    if (!weather || count < 1 || count > 5000) return nullptr;
    try {
        weather->records.resize(static_cast<std::size_t>(count) * 6);
        return weather->records.data();
    } catch (...) {
        return nullptr;
    }
}

int f1_weather_use_records(WeatherContext* weather)
{
    if (!weather) return 0;
    try {
        const auto& raw = weather->records;
        std::vector<f1::WeatherRecord> records;
        for (std::size_t i = 0; i < raw.size(); i += 6) {
            records.push_back({raw[i], {raw[i + 1], raw[i + 2], raw[i + 3], raw[i + 4], raw[i + 5], 0}});
        }
        weather->agent.set_history(std::move(records));
        std::vector<double>().swap(weather->records);
        return 1;
    } catch (...) {
        return 0;
    }
}

void f1_weather_step(WeatherContext* weather, int a, int b, int c, int d)
{
    if (weather) weather->agent.step({a, b, c, d});
}

int* f1_weather_cells(WeatherContext* weather) { return weather ? weather->cells.data() : nullptr; }

void f1_weather_grid_step(WeatherContext* weather, std::size_t count)
{
    if (weather && count <= max_group_size) weather->agent.step(weather->cells.data(), count);
}

int f1_weather_apply(WeatherContext* weather, Context* car, int cell, double lane)
{
    if (!car) return 0;
    try {
        car->engine.set_surface(weather ? std::optional<f1::SurfaceReading>(weather->agent.at(cell, std::isfinite(lane) ? lane : 0)) : std::nullopt);
        return 1;
    } catch (...) {
        return 0;
    }
}

int f1_setup_vehicle(Context* car, double wing, double front_bias)
{
    if (!car) return 0;
    try { car->engine.set_setup(wing, front_bias); return 1; }
    catch (...) { return 0; }
}

void f1_power_aids(Context* car, int drs, int boost, int launch)
{
    if (car) car->engine.request_power_aids(drs != 0, boost != 0, launch != 0);
}

int f1_repair_damage(Context* car)
{
    if (!car) return 0;
    try { car->engine.repair_damage(); return 1; }
    catch (...) { return 0; }
}

int f1_tyre_set(Context* car, int compound)
{
    if (!car) return 0;
    try {
        car->engine.set_compound(static_cast<f1::Compound>(compound));
        return 1;
    } catch (...) {
        return 0;
    }
}

int f1_tyre_condition(Context* car, double temperature, double wear)
{
    if (!car) return 0;
    try {
        car->engine.set_tyre_condition(temperature, wear);
        return 1;
    } catch (...) {
        return 0;
    }
}

const double* f1_weather_snapshot(WeatherContext* weather)
{
    if (!weather) return nullptr;
    const auto mean = weather->agent.mean();
    auto& values = weather->snapshot;
    values[0] = weather->agent.time_s();
    values[1] = mean.air_c;
    values[2] = mean.track_c;
    values[3] = mean.humidity;
    values[4] = mean.wind_mps;
    values[5] = mean.rain;
    values[6] = mean.water;
    values[7] = 1 - 0.60 * mean.rain;
    for (int i = 0; i < weather->agent.cells(); ++i) {
        const auto local = weather->agent.at(i);
        values[8 + 3 * i] = local.water;
        values[9 + 3 * i] = local.rain;
        values[10 + 3 * i] = weather->agent.at(i, 1).water;
    }
    return values.data();
}

const double* f1_snapshot(Context* context)
{
    if (!context) return nullptr;
    const auto& sample = context->engine.snapshot();
    const auto& state = sample.state;
    const auto& forces = sample.forces;
    const auto& config = context->engine.config();
    const auto contact = sample.contact.value_or(f1::TrackContact{});
    context->values = {
        static_cast<double>(sample.tick), sample.time_s, state.position_m.x, state.position_m.y,
        state.heading_rad, state.forward_mps, state.lateral_mps, state.yaw_rate_rad_s,
        sample.input.throttle, sample.input.brake, sample.input.steering_rad,
        forces.drive_n, forces.brake_n, forces.drag_body_n.x, forces.rolling_body_n.x,
        forces.downforce_n, forces.resultant_body_n.x, forces.resultant_body_n.y,
        sample.acceleration_body_mps2.x, sample.acceleration_body_mps2.y,
        forces.drag_body_n.y, forces.rolling_body_n.y, forces.front.tyre_n.x, forces.front.tyre_n.y,
        forces.rear.tyre_n.y, config.front_axle_m, config.rear_axle_m, f1::SimulationEngine::collision_radius_m,
        static_cast<double>(sample.contact.has_value()), contact.point_m.x, contact.point_m.y,
        contact.normal.x, contact.normal.y, contact.penetration_m, contact.impulse_ns.x, contact.impulse_ns.y,
        static_cast<double>(sample.collision_count),
    };
    std::size_t offset = ray_offset;
    for (const auto& ray : sample.rays) {
        context->values[offset++] = ray.angle_rad;
        context->values[offset++] = ray.distance_m;
        context->values[offset++] = static_cast<double>(ray.hit);
    }
    context->values[offset++] = contact.opponent;
    context->values[offset++] = static_cast<double>(sample.vehicle_contact_count);
    for (const auto& ray : sample.rays) context->values[offset++] = ray.opponent;
    context->values[offset++] = static_cast<double>(sample.surface.has_value());
    context->values[offset++] = sample.surface ? sample.surface->water : 0;
    context->values[offset++] = static_cast<double>(sample.tyre.compound);
    context->values[offset++] = sample.tyre.temperature_c;
    context->values[offset++] = sample.tyre.wear;
    context->values[offset++] = sample.tyre.age_s;
    context->values[offset++] = sample.grip_ratio;
    context->values[offset++] = std::max(std::abs(forces.front.slip_angle_rad), std::abs(forces.rear.slip_angle_rad));
    context->values[offset++] = sample.road.elevation_m;
    context->values[offset++] = sample.road.gradient.x;
    context->values[offset++] = sample.road.gradient.y;
    context->values[offset++] = forces.gravity_body_n.x;
    context->values[offset++] = forces.gravity_body_n.y;
    context->values[offset++] = sample.terrain.outside_m;
    context->values[offset++] = sample.terrain.grip_ratio;
    context->values[offset++] = sample.damage.front_wing;
    context->values[offset++] = sample.damage.suspension;
    context->values[offset++] = sample.damage.powertrain;
    context->values[offset++] = sample.energy.joules / 4e6;
    context->values[offset++] = sample.energy.drs;
    context->values[offset++] = sample.energy.deploying;
    context->values[offset++] = sample.wake;
    context->values[offset++] = forces.front.slip_angle_rad;
    context->values[offset++] = forces.rear.slip_angle_rad;
    context->values[offset] = sample.launch_spin;
    return context->values.data();
}

} // extern "C"
