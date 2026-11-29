#pragma once

#include <array>
#include <cstdint>
#include <optional>
#include <vector>

namespace f1 {

enum class WeatherMode { dry, wet, dynamic, historical, custom };
enum class Compound { soft, medium, hard, intermediate, wet };

struct SurfaceReading {
    double air_c = 24;
    double track_c = 36;
    double humidity = 0.46;
    double wind_mps = 2;
    double rain = 0;
    double water = 0;
};

struct WeatherRecord {
    double time_s = 0;
    SurfaceReading reading;
};

class WeatherAgent {
public:
    WeatherAgent(int cells, WeatherMode mode, std::uint32_t seed, double rain);
    void set_history(std::vector<WeatherRecord> records);
    void set_experiment(double humidity, double rain, double delay_s);
    void step(const std::array<int, 4>& passages) { step(passages.data(), passages.size()); }
    void step(const int* passages, std::size_t count);
    SurfaceReading at(int cell, double lane = 0) const;
    SurfaceReading mean() const;
    int cells() const { return static_cast<int>(water_.size()); }
    double time_s() const;

private:
    WeatherMode mode_;
    std::uint32_t random_;
    double phase_;
    double target_rain_ = 0;
    std::uint64_t tick_ = 0;
    std::size_t replay_ = 0;
    SurfaceReading climate_;
    std::vector<double> water_;
    std::vector<double> dry_line_;
    std::vector<WeatherRecord> history_;
    struct Experiment { double humidity; double rain; double delay_s; };
    std::optional<Experiment> experiment_;

    double rain_at(int cell) const;
    double draw();
};

struct TyreState {
    Compound compound = Compound::medium;
    double temperature_c = 82;
    double wear = 0;
    double age_s = 0;
};

class TyreModel {
public:
    void reset(Compound compound);
    void set_condition(double temperature_c, double wear);
    double grip(const SurfaceReading& surface, double speed) const;
    void step(const SurfaceReading& surface, double distance, double speed, double slip, double effort);
    const TyreState& state() const { return state_; }

private:
    TyreState state_;
};

} // namespace f1
