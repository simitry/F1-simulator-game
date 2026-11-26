#include "f1/simulation.hpp"

#include <cstdlib>
#include <iostream>
#include <stdexcept>

void require(bool condition, const char* message)
{
    if (!condition) throw std::runtime_error(message);
}

int main()
{
    try {
        using namespace f1;
        WeatherAgent a(16, WeatherMode::dynamic, 2024, 0);
        WeatherAgent b(16, WeatherMode::dynamic, 2024, 0);
        const auto initial = a.at(3);
        for (int step = 0; step < 85 * 60; ++step) {
            a.step({1, 1, -1, -1});
            b.step({1, 1, -1, -1});
        }
        require(a.at(3).water == b.at(3).water, "La graine doit permettre le rejeu.");
        require(a.at(3).water != initial.water && a.at(3).water != a.at(11).water,
            "L'humidité doit varier dans le temps et l'espace.");

        WeatherAgent replay(10, WeatherMode::historical, 2024, 0);
        replay.set_history({{0, {24, 36, 0.46, 2, 0, 0}}, {30, {20, 26, 0.80, 4, 0.6, 0}}});
        for (int step = 0; step < 15 * 60; ++step) replay.step({-1, -1, -1, -1});
        require(replay.mean().rain > 0.29 && replay.mean().rain < 0.31, "Interpolation du relevé météo.");

        const VehicleState speeding{{0, 0}, 0, 45};
        SimulationEngine dry({}, speeding);
        SimulationEngine wet_slick({}, speeding);
        SimulationEngine wet_tyre({}, speeding);
        SurfaceReading wet;
        wet.water = 0.78;
        wet.rain = 0.35;
        dry.set_surface(SurfaceReading{});
        wet_slick.set_surface(wet);
        wet_tyre.set_surface(wet);
        wet_tyre.set_compound(Compound::wet);
        for (int step = 0; step < 1000; ++step) {
            for (auto* car : {&dry, &wet_slick, &wet_tyre}) car->step({0, 1, 0});
        }
        const auto ds = dry.snapshot();
        const auto ws = wet_slick.snapshot();
        const auto wt = wet_tyre.snapshot();
        std::cout << ds.state.position_m.x << ", " << ws.state.position_m.x << ", " << wt.state.position_m.x << '\n';
        require(ws.state.position_m.x > 1.4 * ds.state.position_m.x, "L'eau doit allonger le freinage avec des slicks.");
        require(wt.state.position_m.x < ws.state.position_m.x * 0.83, "La gomme pluie doit raccourcir le freinage humide.");
        require(ws.grip_ratio < wt.grip_ratio && ds.tyre.wear > 0 && ds.tyre.age_s > 16
            && ds.tyre.temperature_c != 82, "Télémétrie de grip, usure, température et âge.");
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
