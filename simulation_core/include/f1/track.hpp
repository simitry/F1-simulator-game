#pragma once

#include <array>
#include <cstddef>
#include <optional>
#include <vector>

namespace f1 {

struct Vec2 {
    double x = 0.0;
    double y = 0.0;
};

struct TrackRay {
    double angle_rad = 0.0;
    double distance_m = 0.0;
    bool hit = false;
    int opponent = -1;
};

struct TrackContact {
    Vec2 point_m;
    Vec2 normal;
    double penetration_m = 0.0;
    Vec2 impulse_ns;
    int opponent = -1;
};

class TrackLimits {
public:
    static constexpr double ray_range_m = 120.0;
    static constexpr double terrain_range_m = 8.0;
    static constexpr int ray_count = 8;

    TrackLimits() = default;
    TrackLimits(const std::vector<Vec2>& left, const std::vector<Vec2>& right, bool closed = true, bool overlapping = false);
    explicit TrackLimits(const std::vector<std::array<Vec2, 2>>& segments);

    std::array<TrackRay, ray_count> sense(Vec2 position, double heading_rad, double range = ray_range_m) const;
    std::optional<TrackContact> contact(Vec2 from, Vec2 to, double radius_m) const;
    double outside_distance(Vec2 position) const;

private:
    struct Edge {
        Vec2 start;
        Vec2 delta;
        Vec2 low;
        Vec2 high;
        std::size_t order;

        bool overlaps(Vec2 from, Vec2 to, double padding = 0.0) const;
        std::optional<double> intersect(Vec2 origin, Vec2 direction) const;
    };
    struct Strip {
        std::array<Vec2, 4> corners;
        Vec2 low;
        Vec2 high;

        bool contains(Vec2 position) const;
    };
    std::vector<Edge> edges_;
    std::vector<Strip> strips_;
    void add_edge(Vec2 start, Vec2 end);
    void sort_edges();
    double max_width_ = 0;
    bool closed_ = false;
};

} // namespace f1
