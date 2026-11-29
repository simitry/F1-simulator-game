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

        WeatherAgent scenario(5, WeatherMode::custom, 2024, 0.8);
        scenario.set_experiment(0.82, 0.8, 10);
        for (int step = 0; step < 599; ++step) scenario.step({-1, -1, -1, -1});
        require(scenario.mean().rain == 0 && scenario.mean().water == 0, "La pluie doit attendre le délai du scénario.");
        for (int step = 0; step < 1800; ++step) scenario.step({-1, -1, -1, -1});
        require(scenario.mean().rain > 0.55 && scenario.mean().water > 0.12 && scenario.mean().humidity == 0.82,
                "L’averse doit mouiller le circuit en conservant l’humidité réglée.");

        WeatherAgent drying(9, WeatherMode::wet, 2024, 0);
        for (int step = 0; step < 750; ++step) drying.step({10, 10, -1, -1});
        require(drying.at(1, 1).water < drying.at(1).water - 0.10 && drying.at(2, 1).water == drying.at(2).water,
            "Le passage des voitures assèche la trajectoire dans sa zone seulement.");

        const VehicleState speeding{{0, 0}, 0, 45};
        SimulationEngine dry({}, speeding);
        SimulationEngine wet_slick({}, speeding);
        SimulationEngine wet_tyre({}, speeding);
        SimulationEngine configured({}, speeding);
        configured.set_surface(SurfaceReading{});
        configured.set_tyre_condition(65, 0.35);
        require(configured.snapshot().tyre.temperature_c == 65 && configured.snapshot().tyre.wear == 0.35
            && configured.snapshot().grip_ratio < 0.85, "L’état initial des gommes modifie l’adhérence.");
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
