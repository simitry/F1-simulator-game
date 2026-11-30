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
    const auto limited = limits.sense({0, 1}, pi / 2, 4);
    require(!limited[0].hit && near(limited[0].distance_m, 4), "Portée du rayon configurable");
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
    require(hit.damage.front_wing > 0.80 && hit.damage.suspension > 0.30 && hit.damage.powertrain > 0.10,
        "Un impact frontal violent dégrade surtout l’aileron.");
    require(hit.contact->penetration_m > 0 && near(hit.contact->point_m.y, 6), "Pénétration et point de contact");
    car.step({});
    require(!car.snapshot().contact && car.snapshot().collision_count == 1, "Persistance du compteur seul");
    require(car.snapshot().damage.front_wing > 0.80, "Les dégâts persistent après le contact.");
    car.repair_damage();
    require(car.snapshot().damage.front_wing == 0 && car.snapshot().damage.suspension == 0
       && car.snapshot().damage.powertrain == 0, "Le service répare les trois composants à l’arrêt.");
    const auto impact_tick = car.snapshot().tick;
    const double stopped_y = car.snapshot().state.position_m.y;
    for (int i = 0; i < 45; ++i) car.step({-0.35, 0, 0});
    require(car.snapshot().tick == impact_tick + 45 && car.snapshot().collision_count == 1
        && car.snapshot().state.position_m.y < stopped_y - 0.5 && car.snapshot().state.forward_mps < -1,
        "La voiture doit pouvoir reculer après un contact sans réinitialisation.");
    car.reset({{0, 0}});
    require(car.snapshot().collision_count == 0 && car.snapshot().rays[5].hit, "Réinitialisation avec piste");
    require(car.snapshot().damage.front_wing == 0 && car.snapshot().damage.powertrain == 0, "Réinitialisation des dégâts.");

    car.reset({{0, 3.4}, 0.20, 25, 0, 0});
    for (int i = 0; i < 15 && !car.snapshot().contact; ++i) car.step({});
    require(car.snapshot().contact && car.snapshot().state.forward_mps > 12
        && car.snapshot().state.position_m.y <= 3.5, "Un contact rasant conserve du mouvement tangent à la paroi.");
}

void runoff()
{
    const f1::TrackLimits limits(outer, inner);
    require(near(limits.outside_distance({0, 0}), 0) && near(limits.outside_distance({0, 8}), 2)
        && near(limits.outside_distance({-24, 0}), 4) && near(limits.outside_distance({500, 500}), 8),
        "Distance au bord dans le dégagement intérieur et extérieur.");
    f1::SimulationEngine car({}, {{0, 0}, pi / 2, 23, 0, 0});
    car.set_track(limits, f1::TrackBoundary::runoff);
    require(car.snapshot().rays[0].hit && near(car.snapshot().rays[0].distance_m, 6), "Le capteur voit la ligne franchissable.");
    bool crossed = false;
    for (int step = 0; step < 120 && car.snapshot().state.position_m.y < 25; ++step) {
        car.step({0.3, 0, 0});
        const auto& frame = car.snapshot();
        require(!frame.contact && frame.collision_count == 0 && frame.state.forward_mps > 15,
            "Une ligne blanche se franchit sans choc ni immobilisation.");
        if (frame.terrain.outside_m > 6) {
            require(near(frame.terrain.grip_ratio, 0.52) && near(frame.terrain.rolling_multiplier, 6), "Forces de dégagement meuble.");
            crossed = true;
        }
    }
    require(crossed && car.snapshot().state.position_m.y >= 25 && near(car.snapshot().terrain.grip_ratio, 1),
        "Retour à l’adhérence normale après réentrée.");
}

void corner_occlusion()
{
    const f1::TrackLimits bend({{-30, 6}, {24, 6}, {24, 45}}, {{-30, -6}, {36, -6}, {36, 45}}, false);
    f1::SimulationEngine moving({}, {{2, 0}, std::atan2(18.0, 28.0)});
    f1::SimulationEngine stalled({}, {{30, 18}, pi / 2});
    moving.set_track(bend);
    stalled.set_track(bend);
    f1::SimulationEngine* cars[] = {&moving, &stalled};
    const f1::DriverInput inputs[] = {{0, 1, 0}, {0, 1, 0}};
    f1::SimulationEngine::step_group(cars, inputs, 2);
    const auto hidden = moving.snapshot().rays[0];
    require(hidden.hit && hidden.opponent == -1 && hidden.distance_m < 14, "La barrière masque la voiture derrière le virage.");
    moving.reset({{30, 6}, pi / 2});
    stalled.reset({{30, 18}, pi / 2});
    f1::SimulationEngine::step_group(cars, inputs, 2);
    const auto visible = moving.snapshot().rays[0];
    require(visible.hit && visible.opponent == 1 && near(visible.distance_m, 9.45), "Le rayon détecte la voiture après le virage.");
    moving.reset({{12, 0}, 0, 32});
    for (int tick = 0; tick < 60 && !moving.snapshot().contact; ++tick) moving.step({});
    const auto& crash = moving.snapshot();
    require(crash.contact && crash.contact->opponent == -1 && near(crash.contact->point_m.x, 36.0)
        && crash.state.position_m.x <= 33.5 && crash.state.forward_mps == 0, "La paroi extérieure arrête la voiture.");
}

void remote_barriers()
{
    f1::SimulationEngine car({}, {{0, 0}, pi / 2, 22});
    const f1::TrackLimits markings(outer, inner);
    car.set_track(markings, f1::TrackBoundary::runoff);
    car.set_barriers(f1::TrackLimits({std::array<f1::Vec2, 2>{{{-20, 12}, {25, 12}}}}));
    require(near(car.snapshot().rays[0].distance_m, 12), "Le capteur voit la barrière au-delà de la ligne.");
    bool crossed = false;
    for (int step = 0; step < 90 && !car.snapshot().contact; ++step) {
        car.step({0.3, 0, 0});
        if (!car.snapshot().contact && car.snapshot().terrain.outside_m > 0.5) crossed = true;
    }
    require(crossed && car.snapshot().contact && near(car.snapshot().contact->point_m.y, 12)
        && car.snapshot().damage.front_wing > 0.2, "Le dégagement précède le choc avec la barrière physique.");
    car.reset({{0, 0}, pi / 2});
    car.set_track(markings, f1::TrackBoundary::walls);
    require(near(car.snapshot().rays[0].distance_m, 6), "Le couloir temporaire utilise ses propres bords.");
    car.set_track(markings, f1::TrackBoundary::runoff);
    require(near(car.snapshot().rays[0].distance_m, 12), "Les barrières sont retrouvées après le couloir.");
}

void overlapping_track()
{
    const std::vector<f1::Vec2> left = {{-9, -7.586}, {11, 12.414}, {11, -12.414}, {-9, 7.586}, {-9, -7.586}};
    const std::vector<f1::Vec2> right = {{-11, -12.414}, {9, 7.586}, {9, -7.586}, {-11, 12.414}, {-11, -12.414}};
    const f1::TrackLimits overpass(left, right, true, true);
    require(overpass.outside_distance({0, 0}) == 0, "Le croisement projeté appartient aux deux plateaux.");
    require(overpass.outside_distance({0, 4}) > 0.4, "L’espace entre les plateaux reste hors piste.");
}

} // namespace

int main()
{
    try {
        sensors();
        collisions();
        runoff();
        remote_barriers();
        overlapping_track();
        corner_occlusion();
    } catch (const std::exception& exception) {
        std::cerr << exception.what() << '\n';
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
