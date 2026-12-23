#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"
#include "catalog.hpp"
#include "car_loader.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

struct AudioSynthState {
    float phase = 0.0f;
    float turboPhase = 0.0f;
    float targetHz = 55.0f;
    float volume = 0.25f;
    float boost = 0.0f;
    bool hover = false;
    bool muted = false;
};

static AudioSynthState gAudio;

static void VeloceAudioSynth(void* buffer, unsigned int frames) {
    short* out = static_cast<short*>(buffer);
    const float sr = 44100.0f;
    const float invSr = 1.0f / sr;
    for (unsigned int i = 0; i < frames; i++) {
        if (gAudio.muted) { out[i] = 0; continue; }
        gAudio.phase += gAudio.targetHz * invSr;
        if (gAudio.phase > 1.0f) gAudio.phase -= 1.0f;
        gAudio.turboPhase += (1100.0f + gAudio.boost * 1900.0f) * invSr;
        if (gAudio.turboPhase > 1.0f) gAudio.turboPhase -= 1.0f;

        float s = 0.0f;
        if (gAudio.hover) {
            s = std::sin(gAudio.phase * 6.28318f) * 0.45f
              + std::sin(gAudio.phase * 12.56636f) * 0.20f
              + std::sin(gAudio.turboPhase * 6.28318f) * (0.12f + gAudio.boost * 0.14f);
        } else {
            s = std::sin(gAudio.phase * 6.28318f) * 0.38f
              + std::sin(gAudio.phase * 12.56636f) * 0.26f
              + std::sin(gAudio.phase * 18.84955f) * 0.14f
              + std::sin(gAudio.turboPhase * 6.28318f) * (0.04f + gAudio.boost * 0.16f);
        }
        float v = std::max(-1.0f, std::min(1.0f, s * gAudio.volume));
        out[i] = static_cast<short>(v * 18000.0f);
    }
}

static float roadCenterX(float z, bool testSite) {
    if (testSite) return 0.0f;
    return std::sin(z * 0.0045f) * 28.0f + std::sin(z * 0.0017f) * 52.0f;
}

static float rampHeightAt(float z, float relX, bool testSite) {
    if (!testSite) return 0.0f;
    float rz = std::fmod(std::fabs(z), 400.0f);
    if (std::fabs(relX) < 3.6f && rz > 110.0f && rz < 140.0f) return (rz - 110.0f) * 0.11f;
    if (std::fabs(relX) < 3.6f && rz > 260.0f && rz < 292.0f) return (rz - 260.0f) * 0.09f;
    return 0.0f;
}

int main() {
    SetConfigFlags(FLAG_MSAA_4X_HINT | FLAG_WINDOW_RESIZABLE);
    InitWindow(1280, 720, "VELOCE Native 3D Engine (C++ / OpenGL / Raylib)");
    SetTargetFPS(120);

    InitAudioDevice();
    SetAudioStreamBufferSizeDefault(1024);
    AudioStream stream = LoadAudioStream(44100, 16, 1);
    SetAudioStreamCallback(stream, VeloceAudioSynth);
    PlayAudioStream(stream);

    int carId = 0;
    bool testSite = false;
    bool showGarage = false;
    bool showTelemetry = false;
    int skyMode = 0;
    int camMode = 0;

    const CarSpec* spec = &kCatalog[carId];
    Str1CarModel model = loadStr1Car(spec->modelRelPath, Color{ spec->paintR, spec->paintG, spec->paintB, 255 });

    auto switchCar = [&](int nextId) {
        nextId = (nextId + (int)kCatalog.size()) % (int)kCatalog.size();
        if (nextId == carId && model.loaded) return;
        unloadStr1Car(model);
        carId = nextId;
        spec = &kCatalog[carId];
        model = loadStr1Car(spec->modelRelPath, Color{ spec->paintR, spec->paintG, spec->paintB, 255 });
    };

    float carZ = 0.0f, carX = 0.0f, carY = 0.0f, velY = 0.0f;
    float speedMs = 0.0f, heading = 0.0f, steerAngle = 0.0f, wheelSpin = 0.0f;
    float nitro = 100.0f;
    bool boosting = false;
    float bestTrapKmh = 0.0f, distKm = 0.0f, credits = 25000.0f, xp = 0.0f;
    int level = 1, damageSide = 0;
    float damageTimer = 0.0f, elapsed = 0.0f;

    Camera3D cam{};
    cam.up = Vector3{ 0.0f, 1.0f, 0.0f };
    cam.fovy = 58.0f;
    cam.projection = CAMERA_PERSPECTIVE;

    while (!WindowShouldClose()) {
        float dt = std::min(0.05f, GetFrameTime());
        elapsed += dt;

        if (IsKeyPressed(KEY_G)) showGarage = !showGarage;
        if (IsKeyPressed(KEY_T)) showTelemetry = !showTelemetry;
        if (IsKeyPressed(KEY_C)) camMode = (camMode + 1) % 3;
        if (IsKeyPressed(KEY_N)) skyMode = (skyMode + 1) % 3;
        if (IsKeyPressed(KEY_M)) gAudio.muted = !gAudio.muted;
        if (IsKeyPressed(KEY_TAB)) { testSite = !testSite; carZ = 0.0f; carX = roadCenterX(0.0f, testSite); speedMs = 0.0f; }
        if (IsKeyPressed(KEY_F11)) ToggleFullscreen();
        if (IsKeyPressed(KEY_RIGHT_BRACKET) || IsKeyPressed(KEY_E)) switchCar(carId + 1);
        if (IsKeyPressed(KEY_LEFT_BRACKET) || IsKeyPressed(KEY_Q)) switchCar(carId - 1);
        if (IsKeyPressed(KEY_R)) { damageSide = 0; damageTimer = 0.0f; carY = 0.0f; velY = 0.0f; }

        float throttle = (IsKeyDown(KEY_W) || IsKeyDown(KEY_UP)) ? 1.0f : 0.0f;
        float brake = (IsKeyDown(KEY_S) || IsKeyDown(KEY_DOWN)) ? 1.0f : 0.0f;
        float steerInput = 0.0f;
        if (IsKeyDown(KEY_A) || IsKeyDown(KEY_LEFT)) steerInput -= 1.0f;
        if (IsKeyDown(KEY_D) || IsKeyDown(KEY_RIGHT)) steerInput += 1.0f;

        boosting = (IsKeyDown(KEY_LEFT_SHIFT) || IsKeyDown(KEY_RIGHT_SHIFT)) && nitro > 2.0f && throttle > 0.0f;
        if (boosting) nitro = std::max(0.0f, nitro - dt * 22.0f);
        else nitro = std::min(100.0f, nitro + dt * 11.0f);

        float maxMs = (spec->maxSpeedKmh + (boosting ? spec->turboTopBonusKmh : 0.0f)) / 3.6f;
        float accel = (spec->powerHp / 42.0f) * (boosting ? spec->turboPower : 1.0f);

        if (throttle > 0.0f) speedMs += accel * dt * (1.0f - std::min(0.95f, speedMs / maxMs));
        if (brake > 0.0f) speedMs -= 28.0f * dt;
        speedMs *= (1.0f - 0.14f * dt);
        speedMs = std::max(-12.0f, std::min(maxMs, speedMs));

        steerAngle += (steerInput * 0.48f - steerAngle) * std::min(1.0f, dt * 10.0f);
        float turnRate = steerAngle * spec->grip * 0.85f * std::min(1.0f, std::fabs(speedMs) / 14.0f);
        heading -= turnRate * dt;
        heading *= (1.0f - 1.8f * dt);

        carX -= std::sin(heading) * speedMs * dt;
        carZ -= std::cos(heading) * speedMs * dt;
        wheelSpin += (speedMs / std::max(0.25f, model.radius)) * dt;

        float centerX = roadCenterX(carZ, testSite);
        float relX = carX - centerX;
        float halfRoad = testSite ? 18.0f : 9.2f;
        if (std::fabs(relX) > halfRoad) {
            carX = centerX + (relX > 0 ? halfRoad : -halfRoad);
            if (std::fabs(speedMs) > 22.0f) {
                damageSide = relX < 0 ? -1 : 1;
                damageTimer = 4.5f;
                speedMs *= 0.86f;
            }
        }
        if (damageTimer > 0.0f) { damageTimer -= dt; if (damageTimer <= 0.0f) damageSide = 0; }

        float groundY = rampHeightAt(carZ, relX, testSite);
        if (carY > groundY + 0.01f || velY > 0.0f) {
            velY -= 20.0f * dt;
            carY += velY * dt;
            if (carY <= groundY) { carY = groundY; velY = 0.0f; }
        } else {
            float aheadY = rampHeightAt(carZ - 1.0f, relX, testSite);
            if (aheadY < groundY - 0.5f && speedMs > 20.0f) velY = speedMs * 0.22f;
            carY = groundY;
        }

        float hoverOffset = spec->hoverHeight > 0.0f ? spec->hoverHeight + 0.032f * std::sin(elapsed * 3.2f) : 0.0f;
        float kmh = std::fabs(speedMs) * 3.6f;
        if (kmh > bestTrapKmh) bestTrapKmh = kmh;
        float dKm = (kmh / 3600.0f) * dt;
        distKm += dKm;
        if (kmh > 30.0f) {
            credits += dKm * 2200.0f;
            xp += dKm * 200.0f;
            if (xp >= 1000.0f * level) { xp -= 1000.0f * level; level++; }
        }

        int gear = std::max(1, std::min(7, 1 + int(kmh / (spec->maxSpeedKmh / 6.2f))));
        gAudio.hover = spec->isHover;
        gAudio.targetHz = spec->pitchBaseHz * (0.9f + (kmh / (45.0f * gear + 30.0f)) * 2.2f);
        gAudio.boost = boosting ? 1.0f : 0.0f;

        float camDist = camMode == 0 ? 6.8f : camMode == 1 ? 9.8f : 0.4f;
        float camH    = camMode == 0 ? 2.5f : camMode == 1 ? 3.8f : 1.05f;
        cam.target = Vector3{ carX, carY + hoverOffset + 0.9f, carZ - (camMode == 2 ? 10.0f : 0.0f) };
        cam.position = Vector3{
            carX + std::sin(heading) * camDist,
            carY + hoverOffset + camH,
            carZ + std::cos(heading) * camDist
        };
        cam.fovy = 58.0f + std::min(14.0f, kmh * 0.025f) + (boosting ? 8.5f : 0.0f);

        Color skyCol = skyMode == 0 ? Color{ 118, 174, 232, 255 }
                     : skyMode == 1 ? Color{ 226, 128, 76, 255 }
                                    : Color{ 10, 14, 26, 255 };
        Color groundCol = skyMode == 2 ? Color{ 18, 22, 28, 255 }
                        : testSite     ? Color{ 98, 102, 108, 255 }
                                       : Color{ 44, 78, 42, 255 };

        BeginDrawing();
        ClearBackground(skyCol);
        BeginMode3D(cam);

        DrawPlane(Vector3{ centerX, -0.05f, carZ }, Vector2{ 900.0f, 900.0f }, groundCol);

        int startSeg = int(std::floor((carZ - 280.0f) / 10.0f));
        int endSeg = int(std::floor((carZ + 60.0f) / 10.0f));
        for (int i = startSeg; i <= endSeg; i++) {
            float z0 = i * 10.0f;
            float cx = roadCenterX(z0, testSite);
            float w = testSite ? 36.0f : 18.4f;
            Color roadCol = (i % 2 == 0) ? Color{ 42, 46, 52, 255 } : Color{ 48, 52, 58, 255 };
            DrawCube(Vector3{ cx, 0.0f, z0 }, w, 0.08f, 10.2f, roadCol);
            if (i % 2 == 0) DrawCube(Vector3{ cx, 0.05f, z0 }, 0.25f, 0.02f, 5.2f, Color{ 245, 212, 84, 255 });
            DrawCube(Vector3{ cx - w * 0.5f, 0.55f, z0 }, 0.35f, 1.0f, 10.2f, Color{ 165, 174, 184, 255 });
            DrawCube(Vector3{ cx + w * 0.5f, 0.55f, z0 }, 0.35f, 1.0f, 10.2f, Color{ 165, 174, 184, 255 });
            if (i % 4 == 0) {
                DrawCylinder(Vector3{ cx - w * 0.52f, 3.0f, z0 }, 0.12f, 0.16f, 6.0f, 6, Color{ 70, 76, 86, 255 });
                DrawSphere(Vector3{ cx - w * 0.52f + 0.9f, 5.9f, z0 }, 0.32f, skyMode == 2 ? Color{ 255, 232, 165, 255 } : WHITE);
            }
            if (testSite) {
                float ry = rampHeightAt(z0, 0.0f, true);
                if (ry > 0.05f) DrawCube(Vector3{ cx, ry * 0.5f, z0 }, 7.0f, ry, 10.0f, Color{ 242, 148, 36, 255 });
            }
        }

        if (camMode != 2) {
            rlPushMatrix();
            rlTranslatef(carX, carY + hoverOffset + 0.02f, carZ);
            rlRotatef(heading * RAD2DEG, 0.0f, 1.0f, 0.0f);
            if (model.loaded) {
                DrawModel(model.body, Vector3{ 0, 0, 0 }, 1.0f, WHITE);
                if (model.wheel.meshCount > 0 && !spec->isHover) {
                    float wx[4] = { -model.offset, model.offset, -model.offset, model.offset };
                    float wy[4] = { model.frontRadius, model.frontRadius, model.radius, model.radius };
                    float wz[4] = { model.frontZ, model.frontZ, model.rearZ, model.rearZ };
                    for (int w = 0; w < 4; w++) {
                        rlPushMatrix();
                        rlTranslatef(wx[w], wy[w], wz[w]);
                        if (w < 2) rlRotatef(steerAngle * RAD2DEG, 0, 1, 0);
                        rlRotatef(-wheelSpin * RAD2DEG, 1, 0, 0);
                        DrawModel(model.wheel, Vector3{ 0, 0, 0 }, 1.0f, WHITE);
                        rlPopMatrix();
                    }
                }
            } else {
                DrawCube(Vector3{ 0, 0.55f, 0 }, 2.0f, 0.8f, 4.4f, Color{ spec->paintR, spec->paintG, spec->paintB, 255 });
            }
            if (boosting) {
                float fl = 1.4f + 0.6f * std::sin(elapsed * 42.0f);
                DrawCylinderEx(Vector3{ -0.4f, 0.36f, model.tailZ }, Vector3{ -0.4f, 0.36f, model.tailZ + fl }, 0.16f, 0.02f, 8, Color{ 0, 217, 255, 220 });
                DrawCylinderEx(Vector3{  0.4f, 0.36f, model.tailZ }, Vector3{  0.4f, 0.36f, model.tailZ + fl }, 0.16f, 0.02f, 8, Color{ 0, 217, 255, 220 });
            }
            if (spec->isHover) {
                DrawCylinder(Vector3{ 0, -0.18f, 0 }, 1.35f, 1.35f, 0.04f, 16, Color{ 0, 217, 255, 70 });
            }
            rlPopMatrix();
        }

        EndMode3D();

        int W = GetScreenWidth(), H = GetScreenHeight();
        DrawRectangle(18, 16, 360, 74, Color{ 10, 14, 24, 195 });
        DrawText(TextFormat("%s %d | %s", spec->cls, spec->pi, spec->name), 30, 26, 20, WHITE);
        DrawText(TextFormat("LVL %d  |  %d CR  |  %s", level, (int)credits, testSite ? "TEST SITE" : "PASSO SERA"), 30, 56, 15, Color{ 0, 217, 255, 255 });

        DrawRectangle(W - 260, H - 130, 240, 112, Color{ 10, 14, 24, 205 });
        DrawText(TextFormat("%3d", (int)kmh), W - 242, H - 118, 52, WHITE);
        DrawText("km/h", W - 132, H - 82, 18, Color{ 180, 195, 210, 255 });
        DrawText(TextFormat("G%d", gear), W - 66, H - 112, 34, Color{ 255, 195, 52, 255 });
        DrawText("NOS", W - 242, H - 52, 14, Color{ 0, 217, 255, 255 });
        DrawRectangle(W - 200, H - 50, 160, 12, Color{ 40, 48, 60, 255 });
        DrawRectangle(W - 200, H - 50, int(160.0f * (nitro / 100.0f)), 12, boosting ? Color{ 255, 159, 28, 255 } : Color{ 0, 217, 255, 255 });

        DrawText(TextFormat("%d FPS | NATIVE OPENGL", GetFPS()), W - 210, 20, 15, Color{ 52, 230, 163, 255 });
        DrawText("WASD Drive  SHIFT Turbo  Q/E Car  G Garage  TAB Map  T Telemetry  C Cam  N Sky  M Audio  F11 Full", 20, H - 28, 13, Color{ 220, 232, 240, 220 });

        if (damageSide != 0) {
            const char* msg = spec->isHover
                ? (damageSide < 0 ? "Left thruster losing pressure (Press R)" : "Right thruster losing pressure (Press R)")
                : (damageSide < 0 ? "Left tyre losing pressure (Press R)" : "Right tyre losing pressure (Press R)");
            DrawRectangle(W / 2 - 210, 26, 420, 38, Color{ 195, 42, 42, 225 });
            DrawText(msg, W / 2 - 190, 36, 17, WHITE);
        }

        if (showTelemetry) {
            DrawRectangle(18, 106, 260, 128, Color{ 10, 14, 24, 205 });
            DrawText("LIVE TELEMETRY (T)", 30, 116, 14, Color{ 0, 217, 255, 255 });
            DrawText(TextFormat("Peak Trap: %.0f km/h", bestTrapKmh), 30, 140, 15, WHITE);
            DrawText(TextFormat("Distance:  %.2f km", distKm), 30, 160, 15, WHITE);
            DrawText(TextFormat("Air Y:     %.2f m", carY + hoverOffset), 30, 180, 15, WHITE);
            DrawText(TextFormat("STR1 Mesh: %s", model.loaded ? "LOADED" : "FALLBACK"), 30, 200, 15, model.loaded ? GREEN : ORANGE);
        }

        if (showGarage) {
            DrawRectangle(W / 2 - 260, H / 2 - 210, 520, 420, Color{ 10, 14, 24, 235 });
            DrawText("GARAGE — Q/E TO SWITCH CAR (G TO CLOSE)", W / 2 - 230, H / 2 - 194, 17, Color{ 0, 217, 255, 255 });
            for (int i = 0; i < (int)kCatalog.size(); i++) {
                const auto& c = kCatalog[i];
                Color col = (i == carId) ? Color{ 52, 230, 163, 255 } : WHITE;
                DrawText(TextFormat("%s %s %d  %-20s  %3d km/h", (i == carId ? ">" : " "), c.cls, c.pi, c.name, (int)c.maxSpeedKmh),
                         W / 2 - 235, H / 2 - 156 + i * 28, 16, col);
            }
        }

        EndDrawing();
    }

    unloadStr1Car(model);
    UnloadAudioStream(stream);
    CloseAudioDevice();
    CloseWindow();
    return 0;
}
