cmake_minimum_required(VERSION 3.20)
project(F1NeuralRacingCore LANGUAGES CXX)

set(CMAKE_CXX_EXTENSIONS OFF)

add_library(f1_core STATIC src/simulation.cpp)
target_include_directories(f1_core PUBLIC include)
target_compile_features(f1_core PUBLIC cxx_std_17)

add_executable(f1_scenario tools/run_scenario.cpp)
target_link_libraries(f1_scenario PRIVATE f1_core)

include(CTest)
if(BUILD_TESTING)
    add_executable(toolchain_smoke tests/toolchain_smoke.cpp)
    target_link_libraries(toolchain_smoke PRIVATE f1_core)
    add_test(NAME toolchain_smoke COMMAND toolchain_smoke)

    add_executable(vehicle_dynamics_tests tests/vehicle_dynamics_tests.cpp)
    target_link_libraries(vehicle_dynamics_tests PRIVATE f1_core)
    foreach(case IN ITEMS rest acceleration braking steering forces grip coasting input determinism)
        add_test(NAME vehicle_${case} COMMAND vehicle_dynamics_tests ${case})
    endforeach()
endif()
