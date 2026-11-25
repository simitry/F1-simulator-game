#include "f1/simulation.hpp"

#include <cmath>
#include <cstdlib>
#include <iostream>
#include <stdexcept>
#include <vector>

namespace {

constexpr double pi = 3.14159265358979323846;
const std::vector<f1::Vec2> outer = {{-20, -6}, {220, -6}, {220, 36}, {-20, 36}, {-20, -6}};
const std::vector<f1::Vec2> inner = {{-10, 6}, {210, 6}, {210, 24}, {-10, 24}, {-10, 6}};

void require(bool condition, const char* message)
{
    if (!condition) throw std::runtime_error(message);
}

bool near(double a, double b) { return std::abs(a - b) < 1e-9; }

void sensors()
{
    const f1::TrackLimits limits(outer, inner);
    const auto rays = limits.sense({0, 0}, 0);
    require(!rays[0].hit && near(rays[0].distance_m, 120), "Portée en ligne droite");
    require(rays[1].hit && near(rays[1].distance_m, 6 / std::sin(pi / 12)), "Rayon oblique");
    require(rays[5].hit && near(rays[5].distance_m, 6), "Premier bord à gauche");
    require(rays[6].hit && near(rays[6].distance_m, 6), "Bord à droite");
    require(rays[7].hit && near(rays[7].distance_m, 20), "Bord derrière");
    const auto rotated = limits.sense({0, 1}, pi / 2);
    require(rotated[0].hit && near(rotated[0].distance_m, 5), "Rayon tourné avec le cap");
}

void collisions()
{
    const f1::TrackLimits limits(outer, inner);
    const auto swept = limits.contact({0, 0}, {0, 10}, 2.5);
    require(swept && near(swept->point_m.y, 6) && near(swept->normal.y, -1), "Franchissement détecté");
    require(!limits.contact({0, 0}, {5, 0}, 2.5), "Pas de contact en ligne droite");

    f1::SimulationEngine car({}, {{0, 3}, pi / 2, 30, 0, 0});
    car.set_track(limits);
    for (int iteration = 0; iteration < 6 && !car.snapshot().contact; ++iteration) car.step({});
    const auto& hit = car.snapshot();
    require(hit.contact.has_value(), "Contact moteur absent");
    require(hit.state.forward_mps == 0 && hit.state.lateral_mps == 0 && hit.state.yaw_rate_rad_s == 0, "Vitesses après le contact");
    require(hit.state.position_m.y <= 3.5, "Retour au dernier point sûr");
    require(hit.collision_count == 1 && hit.contact->impulse_ns.y < -10000, "Comptage et impulsion");
    require(hit.contact->penetration_m > 0 && near(hit.contact->point_m.y, 6), "Pénétration et point de contact");
    car.step({});
    require(!car.snapshot().contact && car.snapshot().collision_count == 1, "Persistance du compteur seul");
    car.reset({{0, 0}});
    require(car.snapshot().collision_count == 0 && car.snapshot().rays[5].hit, "Réinitialisation avec piste");
}

} // namespace

int main()
{
    try {
        sensors();
        collisions();
    } catch (const std::exception& exception) {
        std::cerr << exception.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
