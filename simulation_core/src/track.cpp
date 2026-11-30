#include "f1/track.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace f1 {
namespace {

constexpr double radians_per_degree = 0.01745329251994329577;
constexpr std::array<int, TrackLimits::ray_count> angles = {0, 15, -15, 45, -45, 90, -90, 180};

Vec2 difference(Vec2 a, Vec2 b) { return {a.x - b.x, a.y - b.y}; }
double dot(Vec2 a, Vec2 b) { return a.x * b.x + a.y * b.y; }
double cross(Vec2 a, Vec2 b) { return a.x * b.y - a.y * b.x; }
Vec2 advance(Vec2 start, Vec2 direction, double distance)
{
    return {start.x + direction.x * distance, start.y + direction.y * distance};
}

} // namespace

TrackLimits::TrackLimits(const std::vector<Vec2>& left, const std::vector<Vec2>& right, bool closed, bool overlapping)
    : closed_(closed)
{
    edges_.reserve(left.size() + right.size());
    for (const auto* loop : {&left, &right}) {
        if (loop->size() < (closed ? 4u : 2u)
            || (closed && (loop->front().x != loop->back().x || loop->front().y != loop->back().y))) {
            throw std::invalid_argument("Bord de piste invalide.");
        }
        for (std::size_t index = 1; index < loop->size(); ++index) {
            add_edge((*loop)[index - 1], (*loop)[index]);
        }
    }
    sort_edges();
    if (overlapping) {
        if (!closed || left.size() != right.size()) throw std::invalid_argument("Les bords du croisement doivent être appariés.");
        strips_.reserve(left.size() - 1);
        for (std::size_t i = 1; i < left.size(); ++i) {
            const auto [a, b, c, d] = std::array<Vec2, 4>{left[i - 1], left[i], right[i], right[i - 1]};
            strips_.push_back({{a, b, c, d}, {std::min({a.x, b.x, c.x, d.x}), std::min({a.y, b.y, c.y, d.y})},
                {std::max({a.x, b.x, c.x, d.x}), std::max({a.y, b.y, c.y, d.y})}});
        }
    }
}

TrackLimits::TrackLimits(const std::vector<std::array<Vec2, 2>>& segments)
{
    edges_.reserve(segments.size());
    for (const auto& segment : segments) add_edge(segment[0], segment[1]);
    sort_edges();
}

void TrackLimits::add_edge(Vec2 a, Vec2 b)
{
    const auto delta = difference(b, a);
    const double length = dot(delta, delta);
    if (!std::isfinite(length) || length == 0.0) throw std::invalid_argument("Segment de bord invalide.");
    edges_.push_back({a, delta, {std::min(a.x, b.x), std::min(a.y, b.y)},
                      {std::max(a.x, b.x), std::max(a.y, b.y)}, edges_.size()});
    max_width_ = std::max(max_width_, std::abs(delta.x));
}

void TrackLimits::sort_edges()
{
    std::sort(edges_.begin(), edges_.end(), [](const Edge& a, const Edge& b) { return a.low.x < b.low.x; });
}

bool TrackLimits::Edge::overlaps(Vec2 from, Vec2 to, double padding) const
{
    return low.x <= std::max(from.x, to.x) + padding && high.x >= std::min(from.x, to.x) - padding
        && low.y <= std::max(from.y, to.y) + padding && high.y >= std::min(from.y, to.y) - padding;
}

std::optional<double> TrackLimits::Edge::intersect(Vec2 origin, Vec2 direction) const
{
    const double denominator = cross(direction, delta);
    if (std::abs(denominator) <= 1e-10) return {};
    const auto offset = difference(start, origin);
    const double along = cross(offset, delta) / denominator;
    const double across = cross(offset, direction) / denominator;
    if (along < 0.0 || along > 1.0 || across < 0.0 || across > 1.0) return {};
    return along;
}

bool TrackLimits::Strip::contains(Vec2 p) const
{
    if (p.x < low.x || p.x > high.x || p.y < low.y || p.y > high.y) return false;
    bool inside = false;
    auto previous = corners.back();
    for (const auto corner : corners) {
        if ((corner.y > p.y) != (previous.y > p.y)) {
            const double x = previous.x + (corner.x - previous.x) * (p.y - previous.y) / (corner.y - previous.y);
            if (x >= p.x) inside = !inside;
        }
        previous = corner;
    }
    return inside;
}

std::array<TrackRay, TrackLimits::ray_count> TrackLimits::sense(Vec2 position, double heading_rad, double range) const
{
    std::array<TrackRay, ray_count> rays{};
    for (std::size_t index = 0; index < rays.size(); ++index) {
        const double angle = angles[index] * radians_per_degree;
        const double bearing = heading_rad + angle;
        const Vec2 direction = {range * std::cos(bearing), range * std::sin(bearing)};
        const Vec2 end = advance(position, direction, 1.0);
        auto& ray = rays[index];
        ray = {angle, range, false};
        const auto start = std::lower_bound(edges_.begin(), edges_.end(), std::min(position.x, end.x) - max_width_,
            [](const Edge& edge, double x) { return edge.low.x < x; });
        for (auto i = start; i != edges_.end() && i->low.x <= std::max(position.x, end.x); ++i) {
            const auto& edge = *i;
            if (!edge.overlaps(position, end)) continue;
            const auto hit = edge.intersect(position, direction);
            if (hit && *hit * range <= ray.distance_m) {
                ray.distance_m = *hit * range;
                ray.hit = true;
            }
        }
    }
    return rays;
}

double TrackLimits::outside_distance(Vec2 position) const
{
    if (!closed_) return 0;
    bool inside = false;
    double nearest = terrain_range_m * terrain_range_m;
    const auto start = std::lower_bound(edges_.begin(), edges_.end(), position.x - terrain_range_m - max_width_,
        [](const Edge& edge, double x) { return edge.low.x < x; });
    for (auto i = start; i != edges_.end() && i->low.x <= position.x + terrain_range_m; ++i) {
        const auto& edge = *i;
        if (edge.low.x <= position.x && position.x < edge.high.x) {
            const double crossing_y = edge.start.y + edge.delta.y * (position.x - edge.start.x) / edge.delta.x;
            if (crossing_y > position.y) inside = !inside;
        }
        if (!edge.overlaps(position, position, terrain_range_m)) continue;
        const double along = std::clamp(dot(difference(position, edge.start), edge.delta) / dot(edge.delta, edge.delta), 0.0, 1.0);
        const auto offset = difference(position, advance(edge.start, edge.delta, along));
        nearest = std::min(nearest, dot(offset, offset));
    }
    // A projected overpass belongs to the track where either road deck covers the position.
    if (!inside) inside = std::any_of(strips_.begin(), strips_.end(), [position](const Strip& strip) {
        return strip.contains(position);
    });
    return inside ? 0 : std::sqrt(nearest);
}

std::optional<TrackContact> TrackLimits::contact(Vec2 from, Vec2 to, double radius_m) const
{
    const auto movement = difference(to, from);
    std::optional<TrackContact> contact;
    double deepest = 0.0;
    double earliest_crossing = 2.0;
    auto order = edges_.size();
    const auto start = std::lower_bound(edges_.begin(), edges_.end(), std::min(from.x, to.x) - radius_m - max_width_,
        [](const Edge& edge, double x) { return edge.low.x < x; });
    for (auto i = start; i != edges_.end() && i->low.x <= std::max(from.x, to.x) + radius_m; ++i) {
        const auto& edge = *i;
        if (!edge.overlaps(from, to, radius_m)) continue;
        const double length_squared = dot(edge.delta, edge.delta);
        const double station = std::clamp(dot(difference(to, edge.start), edge.delta) / length_squared, 0.0, 1.0);
        auto point = advance(edge.start, edge.delta, station);
        const auto offset = difference(to, point);
        const double penetration = radius_m - std::hypot(offset.x, offset.y);
        const auto intersection = edge.intersect(from, movement);
        if (intersection) {
            if (*intersection > earliest_crossing || (*intersection == earliest_crossing && edge.order >= order)) continue;
            earliest_crossing = *intersection;
            point = advance(from, movement, *intersection);
        } else {
            if (earliest_crossing <= 1.0 || penetration <= 0.0 || penetration < deepest
                || (penetration == deepest && edge.order >= order)) continue;
            deepest = penetration;
        }
        order = edge.order;
        const Vec2 outward = {-edge.delta.y, edge.delta.x};
        auto normal = intersection ? outward : offset;
        auto magnitude = std::hypot(normal.x, normal.y);
        if (magnitude == 0.0) {
            normal = outward;
            magnitude = std::sqrt(length_squared);
        }
        const double side = dot(normal, difference(from, point)) < 0.0 ? -1.0 : 1.0;
        contact = TrackContact{point, {side * normal.x / magnitude, side * normal.y / magnitude},
                               std::max(0.0, penetration), {}};
    }
    return contact;
}

} // namespace f1
