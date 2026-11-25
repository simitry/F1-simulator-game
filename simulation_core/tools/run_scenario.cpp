#include "f1/simulation.hpp"

#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <locale>
#include <stdexcept>
#include <string>

namespace {

constexpr int acceleration_ticks = 360;
constexpr int scenario_ticks = 600;

double coordinate(const char* argument)
{
    const std::string value(argument);
    std::size_t length = 0;
    const double number = std::stod(value, &length);
    if (length != value.size() || !std::isfinite(number)) {
        throw std::invalid_argument("Coordonnée ou cap invalide.");
    }
    return number;
}

void write_snapshot(const f1::SimulationSnapshot& snapshot)
{
    const auto& state = snapshot.state;
    const auto& forces = snapshot.forces;
    std::cout << snapshot.tick << ',' << snapshot.time_s
              << ',' << state.position_m.x << ',' << state.position_m.y << ',' << state.heading_rad
              << ',' << state.forward_mps << ',' << state.lateral_mps << ',' << state.yaw_rate_rad_s
              << ',' << snapshot.input.throttle << ',' << snapshot.input.brake
              << ',' << forces.drive_n << ',' << forces.brake_n << ',' << forces.drag_body_n.x
              << ',' << forces.rolling_body_n.x << ',' << forces.downforce_n
              << ',' << forces.resultant_body_n.x << ',' << forces.resultant_body_n.y
              << ',' << snapshot.acceleration_body_mps2.x << '\n';
}

} // namespace

int main(int argc, char** argv)
{
    if (argc != 1 && argc != 4) {
        std::cerr << "Usage : f1_scenario [x_m y_m cap_rad]\n";
        return EXIT_FAILURE;
    }
    try {
        f1::VehicleState initial;
        if (argc == 4) {
            initial.position_m = {coordinate(argv[1]), coordinate(argv[2])};
            initial.heading_rad = coordinate(argv[3]);
        }
        f1::SimulationEngine engine({}, initial);
        std::cout.imbue(std::locale::classic());
        std::cout << std::setprecision(15)
                  << "tick,time_s,x_m,y_m,heading_rad,forward_mps,lateral_mps,yaw_rate_rad_s,"
                     "throttle,brake,drive_n,brake_n,drag_x_n,rolling_x_n,downforce_n,"
                     "resultant_x_n,resultant_y_n,longitudinal_acceleration_mps2\n";
        write_snapshot(engine.snapshot());
        for (int tick = 1; tick <= scenario_ticks; ++tick) {
            const bool accelerating = tick <= acceleration_ticks;
            engine.step({accelerating ? 1.0 : 0.0, accelerating ? 0.0 : 1.0, 0.0});
            write_snapshot(engine.snapshot());
        }
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
    return std::cout ? EXIT_SUCCESS : EXIT_FAILURE;
}
