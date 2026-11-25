#include <cstdlib>
#include <limits>
#include <optional>

int main()
{
    static_assert(std::numeric_limits<double>::is_iec559);
    const std::optional<double> value{1.0};
    return value.value_or(0.0) == 1.0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
