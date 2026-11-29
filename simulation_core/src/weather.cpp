#include "f1/weather.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <utility>

namespace f1 {
namespace {

constexpr double dt = 1.0 / 60.0;
constexpr double circle = 6.28318530717958647692;
double unit(double x) { return std::clamp(x, 0.0, 1.0); }
double mix(double a, double b, double t) { return a + (b - a) * t; }

struct TyreProfile { double nominal; double optimal; double wear_per_m; double wet_loss; double aquaplaning; };
constexpr TyreProfile profiles[] = {
    {1.06, 96, 0.000022, 0.60, 0.21}, {1.00, 90, 0.000016, 0.57, 0.20},
    {0.95, 88, 0.000011, 0.55, 0.19}, {0.97, 72, 0.000018, 0.24, 0.06},
    {0.91, 65, 0.000021, 0.09, 0.02},
};

bool valid(const SurfaceReading& reading)
{
    return std::isfinite(reading.air_c) && std::isfinite(reading.track_c) && std::isfinite(reading.wind_mps)
        && reading.humidity >= 0 && reading.humidity <= 1 && reading.rain >= 0 && reading.rain <= 1;
}

} // namespace

WeatherAgent::WeatherAgent(int cells, WeatherMode mode, std::uint32_t seed, double rain)
    : mode_(mode), random_(seed ? seed : 1), phase_(circle * (seed % 1009) / 1009.0)
{
    if (cells < 1 || cells > 100 || !std::isfinite(rain)
        || mode < WeatherMode::dry || mode > WeatherMode::custom) {
        throw std::invalid_argument("Paramètres météo invalides.");
    }
    water_.resize(static_cast<std::size_t>(cells));
    dry_line_.resize(water_.size());
    target_rain_ = mode == WeatherMode::dynamic ? 0.3 : mode == WeatherMode::custom ? unit(rain) : 0;
    climate_.rain = target_rain_;
    for (int i = 0; i < cells; ++i) {
        if (mode == WeatherMode::wet) water_[i] = 0.68 + 0.10 * std::sin(phase_ + circle * i / cells);
        if (mode == WeatherMode::custom || mode == WeatherMode::dynamic) water_[i] = 0.72 * rain_at(i);
    }
}

void WeatherAgent::set_history(std::vector<WeatherRecord> records)
{
    if (mode_ != WeatherMode::historical || records.empty() || records.front().time_s != 0) {
        throw std::invalid_argument("Le relevé météo doit partir de zéro.");
    }
    double previous = -1;
    for (const auto& item : records) {
        if (!std::isfinite(item.time_s) || item.time_s <= previous || !valid(item.reading)) {
            throw std::invalid_argument("Relevé météo invalide.");
        }
        previous = item.time_s;
    }
    history_ = std::move(records);
    climate_ = history_.front().reading;
    replay_ = 0;
    tick_ = 0;
    std::fill(water_.begin(), water_.end(), climate_.rain * 0.95);
    std::fill(dry_line_.begin(), dry_line_.end(), 0);
}

void WeatherAgent::set_experiment(double humidity, double rain, double delay_s)
{
    if (mode_ != WeatherMode::custom || tick_ != 0 || !(humidity >= 0 && humidity <= 1 && rain >= 0 && rain <= 1)
        || !std::isfinite(delay_s) || delay_s < 0) throw std::invalid_argument("Conditions de scénario invalides.");
    experiment_ = Experiment{humidity, rain, delay_s};
    target_rain_ = delay_s > 0 ? 0 : rain;
    climate_.rain = target_rain_;
    climate_.humidity = humidity;
    climate_.track_c = 36 - 14 * humidity;
    for (int i = 0; i < cells(); ++i) water_[i] = 0.72 * rain_at(i);
}

double WeatherAgent::draw()
{
    random_ ^= random_ << 13;
    random_ ^= random_ >> 17;
    random_ ^= random_ << 5;
    return random_ / 4294967296.0;
}

double WeatherAgent::time_s() const { return tick_ * dt; }

double WeatherAgent::rain_at(int cell) const
{
    if (mode_ != WeatherMode::dynamic && mode_ != WeatherMode::custom) return climate_.rain;
    const double front = std::sin(phase_ + circle * (static_cast<double>(cell) / cells() - time_s() / 165));
    return unit(climate_.rain * (1 + 0.58 * front));
}

void WeatherAgent::step(const std::array<int, 4>& passages)
{
    ++tick_;
    if (experiment_ && time_s() >= experiment_->delay_s) target_rain_ = experiment_->rain;
    if (mode_ == WeatherMode::dynamic && tick_ % (42 * 60) == 0) {
        const double future = draw();
        target_rain_ = unit(target_rain_ + (future > 0.60 ? 0.33 : future < 0.32 ? -0.32 : 0));
    }
    if (mode_ == WeatherMode::historical && !history_.empty()) {
        while (replay_ + 1 < history_.size() && history_[replay_ + 1].time_s <= time_s()) ++replay_;
        const auto& a = history_[replay_];
        const auto& b = history_[std::min(replay_ + 1, history_.size() - 1)];
        const double t = b.time_s > a.time_s ? unit((time_s() - a.time_s) / (b.time_s - a.time_s)) : 0;
        climate_ = {mix(a.reading.air_c, b.reading.air_c, t), mix(a.reading.track_c, b.reading.track_c, t),
                    mix(a.reading.humidity, b.reading.humidity, t), mix(a.reading.wind_mps, b.reading.wind_mps, t),
                    mix(a.reading.rain, b.reading.rain, t), 0};
    } else {
        climate_.rain += (target_rain_ - climate_.rain) * dt / 16;
        climate_.humidity = experiment_ ? experiment_->humidity
            : 0.46 + 0.43 * std::max(climate_.rain, mode_ == WeatherMode::wet ? 0.60 : 0.0);
        climate_.track_c = 36 - 14 * climate_.humidity;
        climate_.air_c = 25 - 7 * climate_.rain;
        climate_.wind_mps = 2 + 3.3 * climate_.rain;
    }
    for (int cell = 0; cell < cells(); ++cell) {
        const auto on_line = std::count(passages.begin(), passages.end(), cell + cells());
        const auto cars = std::count(passages.begin(), passages.end(), cell) + on_line;
        const double drainage = 0.0022 + 0.0024 * (1 - climate_.humidity) + 0.00025 * cars;
        auto& water = water_[cell];
        const double runoff = 0.016 * std::pow(std::max(0.0, water - 0.62), 2);
        water = unit(water + dt * (0.022 * rain_at(cell) * (1 - water) - drainage * water - runoff));
        auto& dry = dry_line_[cell];
        dry = std::clamp(dry + dt * (0.020 * on_line * water - (0.013 + 0.090 * rain_at(cell)) * dry), 0.0, water * 0.58);
    }
}

SurfaceReading WeatherAgent::at(int cell, double lane) const
{
    const int index = std::clamp(cell, 0, cells() - 1);
    auto reading = climate_;
    reading.rain = rain_at(index);
    reading.water = water_[index] - dry_line_[index] * unit(lane);
    return reading;
}

SurfaceReading WeatherAgent::mean() const
{
    auto reading = climate_;
    reading.rain = 0;
    reading.water = 0;
    for (int i = 0; i < cells(); ++i) {
        reading.rain += rain_at(i) / cells();
        reading.water += water_[i] / cells();
    }
    return reading;
}

void TyreModel::reset(Compound compound)
{
    if (compound < Compound::soft || compound > Compound::wet) throw std::invalid_argument("Gomme inconnue.");
    state_ = {compound, profiles[static_cast<int>(compound)].optimal - 8, 0, 0};
}

void TyreModel::set_condition(double temperature_c, double wear)
{
    if (!(temperature_c >= -5 && temperature_c <= 145 && wear >= 0 && wear <= 1)) {
        throw std::invalid_argument("État initial de gomme invalide.");
    }
    state_.temperature_c = temperature_c;
    state_.wear = wear;
}

double TyreModel::grip(const SurfaceReading& surface, double speed) const
{
    const auto& profile = profiles[static_cast<int>(state_.compound)];
    const double thermal = std::max(0.70, 1 - 0.005 * std::abs(state_.temperature_c - profile.optimal));
    const double standing_water = unit((surface.water - 0.20) / 0.80);
    const double aquaplaning_speed = 27 + 20 * (1 - standing_water);
    const double water_speed = unit((speed - aquaplaning_speed) / 34);
    const double wet = 1 - surface.water * profile.wet_loss
        - standing_water * profile.aquaplaning * water_speed * water_speed;
    return std::clamp(profile.nominal * thermal * wet * (1 - 0.36 * state_.wear), 0.20, 1.08);
}

void TyreModel::step(const SurfaceReading& surface, double distance, double speed, double slip, double effort)
{
    const auto& profile = profiles[static_cast<int>(state_.compound)];
    const double work = unit(effort) + std::min(1.2, 5 * std::abs(slip));
    const double heating = 0.018 * speed + 1.15 * work;
    const double cooling = (0.010 + 0.022 * surface.water) * (state_.temperature_c - surface.track_c);
    state_.temperature_c = std::clamp(state_.temperature_c + dt * (heating - cooling), -5.0, 145.0);
    const double overheat = std::max(0.0, (state_.temperature_c - profile.optimal) / 55);
    state_.wear = unit(state_.wear + profile.wear_per_m * distance * (1 + work + overheat));
    state_.age_s += dt;
}

} // namespace f1
