#include "f1/simulation.hpp"

#include <cmath>
#include <cstdlib>
#include <initializer_list>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>

namespace {

using f1::DriverInput;
using f1::SimulationEngine;
using f1::VehicleConfig;
using f1::VehicleState;

void require(bool condition, const char* message)
{
    if (!condition) {
        throw std::runtime_error(message);
    }
}

void near(double actual, double expected, double tolerance, const char* message)
{
    if (!std::isfinite(actual) || std::abs(actual - expected) > tolerance) {
        std::cerr << "Valeur " << actual << ", attendue " << expected << ", tolérance " << tolerance << '\n';
        throw std::runtime_error(message);
    }
}

VehicleState at_speed(double forward_mps)
{
    VehicleState state;
    state.forward_mps = forward_mps;
    return state;
}

void advance(SimulationEngine& engine, DriverInput input, int ticks)
{
    for (int index = 0; index < ticks; ++index) {
        engine.step(input);
    }
}

void rest()
{
    SimulationEngine engine;
    advance(engine, {}, 60);
    advance(engine, {0.0, 1.0, 0.4}, 60);
    const auto& state = engine.snapshot().state;
    near(state.position_m.x, 0.0, 0.0, "La monoplace immobile avance.");
    near(state.position_m.y, 0.0, 0.0, "Le braquage à l’arrêt déplace la monoplace.");
    near(state.yaw_rate_rad_s, 0.0, 0.0, "Le braquage à l’arrêt crée du lacet.");
    near(engine.snapshot().time_s, 2.0, 1e-12, "Cadence de publication erronée.");
}

void acceleration()
{
    SimulationEngine engine;
    double previous = 0.0;
    for (int tick = 1; tick <= 360; ++tick) {
        engine.step({1.0, 0.0, 0.0});
        const auto& snapshot = engine.snapshot();
        require(snapshot.tick == static_cast<std::uint64_t>(tick), "Un pas est perdu.");
        require(snapshot.state.forward_mps > previous, "La vitesse ne croît pas en ligne droite.");
        require(snapshot.forces.drive_n > 0.0, "La traction arrière est absente.");
        previous = snapshot.state.forward_mps;
    }
    const auto& state = engine.snapshot().state;
    require(state.forward_mps > 35.0 && state.forward_mps < 75.0, "Vitesse hors du domaine attendu de l’essai.");
    near(state.position_m.y, 0.0, 1e-12, "Trajectoire droite non conservée.");
    near(state.heading_rad, 0.0, 1e-12, "Cap droit non conservé.");
}

void braking()
{
    SimulationEngine engine({}, at_speed(55.0));
    double previous = engine.snapshot().state.forward_mps;
    for (int index = 0; index < 360; ++index) {
        engine.step({1.0, 1.0, 0.0});
        const auto& snapshot = engine.snapshot();
        require(snapshot.state.forward_mps >= 0.0 && snapshot.state.forward_mps <= previous,
                "Le freinage doit réduire la vitesse sans inversion.");
        near(snapshot.forces.drive_n, 0.0, 0.0, "La priorité du frein est perdue.");
        previous = snapshot.state.forward_mps;
    }
    near(previous, 0.0, 1e-10, "La voiture ne s’arrête pas.");
    require(engine.snapshot().state.position_m.x > 0.0, "La distance d’arrêt est nulle.");
}

void steering()
{
    SimulationEngine left({}, at_speed(30.0));
    SimulationEngine right({}, at_speed(30.0));
    advance(left, {0.18, 0.0, 0.055}, 60);
    advance(right, {0.18, 0.0, -0.055}, 60);
    const auto& a = left.snapshot();
    const auto& b = right.snapshot();
    require(a.state.position_m.y > 2.0 && a.state.yaw_rate_rad_s > 0.0, "Braquage à gauche incohérent.");
    require(a.forces.front.tyre_n.y > 0.0, "La force latérale avant manque en virage.");
    near(a.state.position_m.x, b.state.position_m.x, 1e-10, "Asymétrie longitudinale.");
    near(a.state.position_m.y, -b.state.position_m.y, 1e-10, "Asymétrie latérale.");
    near(a.state.heading_rad, -b.state.heading_rad, 1e-10, "Asymétrie de cap.");
}

void forces()
{
    SimulationEngine slow({}, at_speed(20.0));
    SimulationEngine fast({}, at_speed(40.0));
    const auto& parameters = fast.config();
    const auto& snapshot = fast.snapshot();
    const auto& result = snapshot.forces;
    const double dynamic_pressure = 0.5 * parameters.air_density_kg_per_m3 * 40.0 * 40.0;
    near(result.drag_body_n.x, -dynamic_pressure * parameters.drag_area_m2, 1e-9, "Traînée incohérente.");
    near(result.downforce_n, dynamic_pressure * parameters.downforce_area_m2, 1e-9, "Appui incohérent.");
    near(result.drag_body_n.x, 4.0 * slow.snapshot().forces.drag_body_n.x, 1e-9, "Traînée non quadratique.");
    near(result.front.normal_load_n + result.rear.normal_load_n,
         parameters.mass_kg * 9.80665 + result.downforce_n, 1e-9, "Bilan vertical incohérent.");
    near(result.resultant_body_n.x, result.drag_body_n.x + result.rolling_body_n.x, 1e-9,
         "Les résistances sont omises du bilan.");
    near(snapshot.acceleration_body_mps2.x, result.resultant_body_n.x / parameters.mass_kg, 1e-12,
         "La seconde loi de Newton est violée.");
}

void grip()
{
    VehicleConfig config;
    config.friction_coefficient = 0.7;
    SimulationEngine engine(config, at_speed(35.0));
    engine.step({0.0, 1.0, 0.4});
    const auto& result = engine.snapshot().forces;
    for (const auto& axle : {result.front, result.rear}) {
        require(std::hypot(axle.tyre_n.x, axle.tyre_n.y) <= config.friction_coefficient * axle.normal_load_n + 1e-9,
                "La force combinée excède le cercle d’adhérence.");
    }
    require(result.brake_n > 0.0 && result.brake_n < config.max_brake_force_n, "Saturation absente ou incohérente.");
}

void coasting()
{
    VehicleConfig config;
    config.drag_area_m2 = 0.0;
    config.downforce_area_m2 = 0.0;
    config.rolling_coefficient = 0.0;
    auto initial = at_speed(28.0);
    initial.heading_rad = 0.65;
    SimulationEngine engine(config, initial);
    advance(engine, {}, 600);
    const auto& snapshot = engine.snapshot();
    near(snapshot.time_s, 10.0, 1e-12, "Durée erronée.");
    near(snapshot.state.forward_mps, 28.0, 1e-12, "La vitesse dérive sans force.");
    near(snapshot.state.position_m.x, 280.0 * std::cos(0.65), 1e-8, "Projection X incorrecte.");
    near(snapshot.state.position_m.y, 280.0 * std::sin(0.65), 1e-8, "Projection Y incorrecte.");
}

template<typename Action>
void rejects(Action action, const char* message)
{
    try {
        action();
    } catch (const std::invalid_argument&) {
        return;
    }
    throw std::runtime_error(message);
}

void input()
{
    SimulationEngine engine;
    engine.step({7.0, -1.0, 3.0});
    near(engine.snapshot().input.throttle, 1.0, 0.0, "Accélérateur non borné.");
    near(engine.snapshot().input.brake, 0.0, 0.0, "Frein non borné.");
    near(engine.snapshot().input.steering_rad, engine.config().max_steering_rad, 0.0, "Braquage non borné.");
    rejects([&] { engine.step({0.0, 0.0, std::numeric_limits<double>::quiet_NaN()}); }, "NaN accepté.");
    rejects([&] { engine.reset(at_speed(-1.0)); }, "Vitesse initiale négative acceptée.");
    require(engine.snapshot().tick == 1, "Une commande invalide modifie l’état.");
    const auto invalid_config = [] {
        VehicleConfig config;
        config.mass_kg = 0.0;
        SimulationEngine invalid(config);
    };
    rejects(invalid_config, "Masse nulle acceptée.");
    engine.reset(at_speed(20.0));
    require(engine.snapshot().tick == 0, "La réinitialisation conserve le compteur.");
}

void determinism()
{
    SimulationEngine first;
    SimulationEngine second;
    for (int tick = 0; tick < 7200; ++tick) {
        const bool slowing = tick % 600 >= 510;
        const DriverInput input = {0.85, slowing ? 0.65 : 0.0, 0.2 * std::sin(tick * 0.013)};
        first.step(input);
        second.step(input);
        const auto& a = first.snapshot().state;
        const auto& b = second.snapshot().state;
        near(a.position_m.x, b.position_m.x, 0.0, "Rejeu divergent en X.");
        near(a.position_m.y, b.position_m.y, 0.0, "Rejeu divergent en Y.");
        near(a.forward_mps, b.forward_mps, 0.0, "Rejeu divergent en vitesse.");
        near(a.heading_rad, b.heading_rad, 0.0, "Rejeu divergent en cap.");
        require(a.forward_mps < 105.0, "Vitesse hors du domaine de l’essai prolongé.");
    }
}

void grade()
{
    VehicleConfig config;
    config.drag_area_m2 = 0.0;
    config.downforce_area_m2 = 0.0;
    config.rolling_coefficient = 0.0;
    SimulationEngine uphill(config, at_speed(25)), downhill(config, at_speed(25)), parked(config);
    uphill.set_road({380, {0.17, 0}});
    downhill.set_road({420, {-0.17, 0}});
    parked.set_road({420, {-0.17, 0.09}});
    advance(uphill, {}, 60);
    advance(downhill, {}, 60);
    advance(parked, {0, 1, 0}, 60);
    const double expected = 9.80665 * 0.17 / std::hypot(1, 0.17);
    near(uphill.snapshot().state.forward_mps, 25.0 - expected, 1e-8, "La montée doit ralentir la monoplace.");
    near(downhill.snapshot().state.forward_mps, 25.0 + expected, 1e-8, "La descente doit accélérer la monoplace.");
    near(uphill.snapshot().road.elevation_m, 380, 0, "L’instantané conserve l’altitude.");
    near(std::hypot(parked.snapshot().state.position_m.x, parked.snapshot().state.position_m.y), 0, 1e-8,
         "Le frein maintient la position sur une pente.");
}

} // namespace

int main(int argc, char** argv)
{
    using Test = void (*)();
    const struct { const char* name; Test run; } cases[] = {
        {"rest", rest}, {"acceleration", acceleration}, {"braking", braking},
        {"steering", steering}, {"forces", forces}, {"grip", grip}, {"coasting", coasting},
        {"input", input}, {"determinism", determinism}, {"grade", grade},
    };
    if (argc == 2) {
        for (const auto& test : cases) {
            if (std::string(argv[1]) != test.name) {
                continue;
            }
            try {
                test.run();
                return EXIT_SUCCESS;
            } catch (const std::exception& error) {
                std::cerr << error.what() << '\n';
                return EXIT_FAILURE;
            }
        }
    }
    std::cerr << "Cas de test inconnu.\n";
    return EXIT_FAILURE;
}
