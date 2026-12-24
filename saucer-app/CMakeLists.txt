cmake_minimum_required(VERSION 3.25)
project(VELOCE-Saucer LANGUAGES CXX VERSION 5.0.0)

set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)
FetchContent_Declare(
  saucer
  GIT_REPOSITORY https://github.com/saucer/saucer.git
  GIT_TAG v8.0.5
)
FetchContent_MakeAvailable(saucer)

if(WIN32)
  add_executable(VELOCE-Saucer WIN32 src/main.cpp)
  target_link_options(VELOCE-Saucer PRIVATE "$<$<CXX_COMPILER_ID:MSVC>:/ENTRY:mainCRTStartup>")
else()
  add_executable(VELOCE-Saucer src/main.cpp)
endif()

target_compile_features(VELOCE-Saucer PRIVATE cxx_std_23)
target_link_libraries(VELOCE-Saucer PRIVATE saucer::saucer)

# Copy prepared offline web assets (dist/ + Forza v5.0.0 modules) beside the executable
set(VELOCE_APP_DIR "${CMAKE_CURRENT_SOURCE_DIR}/app")
if(EXISTS "${VELOCE_APP_DIR}")
  add_custom_command(TARGET VELOCE-Saucer POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_directory
      "${VELOCE_APP_DIR}"
      "$<TARGET_FILE_DIR:VELOCE-Saucer>/app"
    COMMENT "Copying VELOCE offline assets beside VELOCE-Saucer executable"
  )
endif()
