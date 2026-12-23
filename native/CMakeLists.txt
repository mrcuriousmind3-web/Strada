cmake_minimum_required(VERSION 3.16)
project(VELOCE_Native LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)
set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(BUILD_GAMES OFF CACHE BOOL "" FORCE)
set(SUPPORT_FILEFORMAT_OBJ OFF CACHE BOOL "" FORCE)

FetchContent_Declare(
  raylib
  GIT_REPOSITORY https://github.com/raysan5/raylib.git
  GIT_TAG 5.5
  GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(raylib)

add_executable(VELOCE src/main.cpp)
target_include_directories(VELOCE PRIVATE src)
target_link_libraries(VELOCE PRIVATE raylib)

if(WIN32)
  target_link_libraries(VELOCE PRIVATE winmm gdi32 opengl32)
  if(MSVC)
    target_compile_options(VELOCE PRIVATE /O2 /W3)
  endif()
elseif(UNIX)
  target_link_libraries(VELOCE PRIVATE m pthread dl rt X11 GL)
  target_compile_options(VELOCE PRIVATE -O2 -Wall)
endif()

set(MODELS_SRC "${CMAKE_SOURCE_DIR}/../public/models")
add_custom_command(TARGET VELOCE POST_BUILD
  COMMAND ${CMAKE_COMMAND} -E copy_directory "${MODELS_SRC}" "$<TARGET_FILE_DIR:VELOCE>/models"
  COMMENT "Bundling VELOCE STR1 .car 3D models into native package..."
)
