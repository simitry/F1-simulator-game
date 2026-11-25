#include "f1/simulation.hpp"

#include <array>
#include <cstddef>

namespace {

constexpr int abi_version = 1;
constexpr std::size_t snapshot_size = 20;

f1::VehicleState pose(double x, double y, double heading)
{
    return {{x, y}, heading, 0.0, 0.0, 0.0};
}

struct Context {
    f1::SimulationEngine engine;
    std::array<double, snapshot_size> values{};
};

} // namespace

extern "C" {

int f1_abi_version() { return abi_version; }
int f1_snapshot_size() { return static_cast<int>(snapshot_size); }

Context* f1_create(double x, double y, double heading)
{
    try {
        return new Context{f1::SimulationEngine({}, pose(x, y, heading)), {}};
    } catch (...) {
        return nullptr;
    }
}

void f1_destroy(Context* context) { delete context; }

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

const double* f1_snapshot(Context* context)
{
    if (!context) return nullptr;
    const auto& sample = context->engine.snapshot();
    const auto& state = sample.state;
    const auto& forces = sample.forces;
    context->values = {
        static_cast<double>(sample.tick), sample.time_s, state.position_m.x, state.position_m.y,
        state.heading_rad, state.forward_mps, state.lateral_mps, state.yaw_rate_rad_s,
        sample.input.throttle, sample.input.brake, sample.input.steering_rad,
        forces.drive_n, forces.brake_n, forces.drag_body_n.x, forces.rolling_body_n.x,
        forces.downforce_n, forces.resultant_body_n.x, forces.resultant_body_n.y,
        sample.acceleration_body_mps2.x, sample.acceleration_body_mps2.y,
    };
    return context->values.data();
}

} // extern "C"
