#include "f1/simulation.hpp"

#include <cmath>
#include <cstdlib>
#include <iostream>

int main()
{
    f1::SimulationEngine trailing({}, {{0, 0}, 0, 24});
    f1::SimulationEngine leading({}, {{8, 0}, 0, 5});
    f1::SimulationEngine parallel({}, {{0, 4}, 0, 24});
    f1::SimulationEngine* grid[] = {&trailing, &leading, &parallel};
    const f1::DriverInput inputs[] = {{}, {}, {}};
    f1::SimulationEngine::step_group(grid, inputs, 3);
    const auto front = trailing.snapshot().rays[0];
    if (!front.hit || front.opponent != 1 || front.distance_m > 5.5 || front.distance_m < 4.5) {
        std::cerr << "Le capteur avant doit détecter la monoplace qui précède.\n";
        return EXIT_FAILURE;
    }
    for (int i = 0; i < 35 && trailing.snapshot().vehicle_contact_count == 0; ++i) {
        f1::SimulationEngine::step_group(grid, inputs, 3);
    }
    const auto a = trailing.snapshot();
    const auto b = leading.snapshot();
    if (!a.contact || a.contact->opponent != 1 || !b.contact || b.contact->opponent != 0
        || a.contact->impulse_ns.x >= 0 || b.contact->impulse_ns.x <= 0
        || std::abs(a.contact->impulse_ns.x + b.contact->impulse_ns.x) > 1e-8
        || a.state.forward_mps > 16 || b.state.forward_mps < 13
        || a.tick != b.tick || parallel.snapshot().vehicle_contact_count != 0) {
        std::cerr << "L’impulsion doit ralentir la voiture suiveuse et accélérer celle qui précède.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
