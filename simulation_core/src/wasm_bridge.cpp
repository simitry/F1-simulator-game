#include "f1/simulation.hpp"

#include <array>
#include <cstddef>
#include <vector>

namespace {

constexpr int abi_version = 3;
constexpr std::size_t ray_offset = 37;
constexpr std::size_t race_offset = ray_offset + 3 * f1::TrackLimits::ray_count;
constexpr std::size_t snapshot_size = race_offset + 2 + f1::TrackLimits::ray_count;

f1::VehicleState pose(double x, double y, double heading)
{
    return {{x, y}, heading, 0.0, 0.0, 0.0};
}

struct Context {
    f1::SimulationEngine engine;
    std::array<double, snapshot_size> values{};
    std::vector<double> track_points;
    std::size_t left_count = 0;
    std::array<double, 12> commands{};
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

int f1_set_track(Context* context)
{
    if (!context || context->track_points.empty()) return 0;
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
        context->engine.set_track(f1::TrackLimits(left, right));
        std::vector<double>().swap(context->track_points);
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
    if (!first || !second || !third || !fourth) return 0;
    try {
        f1::SimulationEngine* engines[] = {&first->engine, &second->engine, &third->engine, &fourth->engine};
        std::array<f1::DriverInput, 4> inputs{};
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            inputs[i] = {first->commands[3 * i], first->commands[3 * i + 1], first->commands[3 * i + 2]};
        }
        f1::SimulationEngine::step_group(engines, inputs.data(), inputs.size());
        return 1;
    } catch (...) {
        return 0;
    }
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
    return context->values.data();
}

} // extern "C"
