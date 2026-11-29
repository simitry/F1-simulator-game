cmake_minimum_required(VERSION 3.20)
project(F1NeuralRacingCore LANGUAGES CXX)

set(CMAKE_CXX_EXTENSIONS OFF)

add_library(f1_core STATIC src/simulation.cpp src/track.cpp src/weather.cpp)
target_include_directories(f1_core PUBLIC include)
target_compile_features(f1_core PUBLIC cxx_std_17)

if(EMSCRIPTEN)
    target_compile_options(f1_core PRIVATE -fexceptions)
    add_executable(f1_wasm src/wasm_bridge.cpp)
    target_link_libraries(f1_wasm PRIVATE f1_core)
    target_compile_options(f1_wasm PRIVATE -fexceptions)
    set_target_properties(f1_wasm PROPERTIES OUTPUT_NAME f1_engine SUFFIX ".mjs")
    target_link_options(f1_wasm PRIVATE
        --no-entry
        -fexceptions
        -sMODULARIZE=1
        -sEXPORT_ES6=1
        -sENVIRONMENT=web,worker
        -sFILESYSTEM=0
        -sALLOW_MEMORY_GROWTH=1
        -sEXPORTED_RUNTIME_METHODS=HEAPF64,HEAPU32,HEAP32
        -sEXPORTED_FUNCTIONS=_f1_abi_version,_f1_snapshot_size,_f1_create,_f1_destroy,_f1_reset,_f1_step,_f1_snapshot,_f1_track_buffer,_f1_set_track,_f1_barrier_buffer,_f1_set_barriers,_f1_group_commands,_f1_group_step,_f1_group_handles,_f1_grid_step,_f1_weather_create,_f1_weather_destroy,_f1_weather_records,_f1_weather_use_records,_f1_weather_step,_f1_weather_cells,_f1_weather_grid_step,_f1_weather_apply,_f1_weather_snapshot,_f1_tyre_set,_f1_tyre_grips,_f1_set_road,_f1_create_experiment,_f1_weather_experiment,_f1_tyre_condition,_f1_setup_vehicle,_f1_power_aids,_f1_repair_damage
    )
    install(FILES "$<TARGET_FILE:f1_wasm>" "${CMAKE_CURRENT_BINARY_DIR}/f1_engine.wasm" DESTINATION .)
    return()
endif()

add_executable(f1_scenario tools/run_scenario.cpp)
target_link_libraries(f1_scenario PRIVATE f1_core)

include(CTest)
if(BUILD_TESTING)
    add_executable(toolchain_smoke tests/toolchain_smoke.cpp)
    target_link_libraries(toolchain_smoke PRIVATE f1_core)
    add_test(NAME toolchain_smoke COMMAND toolchain_smoke)

    add_executable(track_diagnostics_tests tests/track_diagnostics_tests.cpp)
    target_link_libraries(track_diagnostics_tests PRIVATE f1_core)
    add_test(NAME track_diagnostics COMMAND track_diagnostics_tests)

    add_executable(race_contacts_tests tests/race_contacts_tests.cpp)
    target_link_libraries(race_contacts_tests PRIVATE f1_core)
    add_test(NAME race_contacts COMMAND race_contacts_tests)

    add_executable(weather_tests tests/weather_tests.cpp)
    target_link_libraries(weather_tests PRIVATE f1_core)
    add_test(NAME weather_tyres COMMAND weather_tests)

    add_executable(vehicle_dynamics_tests tests/vehicle_dynamics_tests.cpp)
    target_link_libraries(vehicle_dynamics_tests PRIVATE f1_core)
    foreach(case IN ITEMS rest acceleration braking steering forces grip coasting input determinism grade)
        add_test(NAME vehicle_${case} COMMAND vehicle_dynamics_tests ${case})
    endforeach()
endif()
