cmake_minimum_required(VERSION 3.20)
project(F1NeuralRacingCore LANGUAGES CXX)

set(CMAKE_CXX_EXTENSIONS OFF)

add_library(f1_core INTERFACE)
target_compile_features(f1_core INTERFACE cxx_std_17)

include(CTest)
if(BUILD_TESTING)
    add_executable(toolchain_smoke tests/toolchain_smoke.cpp)
    target_link_libraries(toolchain_smoke PRIVATE f1_core)
    add_test(NAME toolchain_smoke COMMAND toolchain_smoke)
endif()
