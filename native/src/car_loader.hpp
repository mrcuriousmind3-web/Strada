#pragma once
#include "raylib.h"
#include <cstdint>
#include <cstring>
#include <fstream>
#include <string>
#include <vector>

struct Str1CarModel {
    bool loaded = false;
    float offset = 0.86f;
    float radius = 0.35f;
    float frontRadius = 0.35f;
    float rearZ = 1.40f;
    float frontZ = -1.40f;
    float tailZ = 2.30f;
    Model body{};
    Model wheel{};
};

static inline Color materialColor(int matId, Color paint) {
    switch (matId) {
        case 0:  return paint;
        case 1:  return Color{ 38, 62, 86, 220 };
        case 2:  return Color{ 22, 24, 29, 255 };
        case 3:  return Color{ 30, 33, 38, 255 };
        case 4:  return Color{ 182, 190, 198, 255 };
        case 5:  return Color{ 225, 232, 238, 255 };
        case 6:  return Color{ 26, 28, 30, 255 };
        case 7:  return Color{ 170, 26, 40, 255 };
        case 8:  return Color{ 240, 38, 38, 255 };
        case 9:  return Color{ 255, 76, 62, 255 };
        case 10: return Color{ 245, 248, 252, 255 };
        case 11: return Color{ 226, 222, 206, 255 };
        case 12: return Color{ 44, 128, 245, 255 };
        case 13: return Color{ 218, 178, 62, 255 };
        case 14: return Color{ 42, 46, 54, 255 };
        case 15: return Color{ 192, 200, 210, 255 };
        case 16: return Color{ 220, 36, 46, 255 };
        case 17: return Color{ 138, 146, 156, 255 };
        default: return paint;
    }
}

static inline uint32_t readU32(const uint8_t* p) { uint32_t v; std::memcpy(&v, p, 4); return v; }
static inline float readF32(const uint8_t* p) { float v; std::memcpy(&v, p, 4); return v; }
static inline int16_t readI16(const uint8_t* p) { int16_t v; std::memcpy(&v, p, 2); return v; }

static inline Mesh buildStr1Mesh(const uint8_t* data, size_t size, size_t& cursor, Color paint) {
    Mesh mesh{};
    if (cursor + 8 > size) return mesh;
    uint32_t vCount = readU32(data + cursor);
    uint32_t iCount = readU32(data + cursor + 4);
    cursor += 8;
    size_t vBytes = size_t(vCount) * 16;
    size_t iBytes = size_t(iCount) * 4;
    if (vCount == 0 || iCount == 0 || cursor + vBytes + iBytes > size) return mesh;

    const uint8_t* vPtr = data + cursor; cursor += vBytes;
    const uint8_t* iPtr = data + cursor; cursor += iBytes;

    int triCount = int(iCount / 3);
    int outVerts = triCount * 3;
    mesh.vertexCount = outVerts;
    mesh.triangleCount = triCount;
    mesh.vertices = (float*)MemAlloc(size_t(outVerts) * 3 * sizeof(float));
    mesh.normals  = (float*)MemAlloc(size_t(outVerts) * 3 * sizeof(float));
    mesh.colors   = (unsigned char*)MemAlloc(size_t(outVerts) * 4);

    for (int t = 0; t < triCount; t++) {
        for (int k = 0; k < 3; k++) {
            uint32_t idx = readU32(iPtr + (size_t(t) * 3 + k) * 4);
            if (idx >= vCount) idx = 0;
            const uint8_t* v = vPtr + size_t(idx) * 16;
            float px = readI16(v + 0) / 12000.0f;
            float py = readI16(v + 2) / 12000.0f;
            float pz = readI16(v + 4) / 12000.0f;
            float nx = readI16(v + 6) / 32000.0f;
            float ny = readI16(v + 8) / 32000.0f;
            float nz = readI16(v + 10) / 32000.0f;
            int mat  = readI16(v + 12);
            int ao   = readI16(v + 14);
            if (ao < 40 || ao > 255) ao = 220;
            float aoF = ao / 255.0f;

            int o = t * 3 + k;
            mesh.vertices[o * 3 + 0] = px;
            mesh.vertices[o * 3 + 1] = py;
            mesh.vertices[o * 3 + 2] = pz;
            mesh.normals[o * 3 + 0] = nx;
            mesh.normals[o * 3 + 1] = ny;
            mesh.normals[o * 3 + 2] = nz;

            Color c = materialColor(mat, paint);
            mesh.colors[o * 4 + 0] = (unsigned char)(c.r * aoF);
            mesh.colors[o * 4 + 1] = (unsigned char)(c.g * aoF);
            mesh.colors[o * 4 + 2] = (unsigned char)(c.b * aoF);
            mesh.colors[o * 4 + 3] = c.a;
        }
    }

    UploadMesh(&mesh, false);
    return mesh;
}

static inline Str1CarModel loadStr1Car(const std::string& path, Color paint) {
    Str1CarModel out;
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    if (!in) return out;
    auto len = static_cast<size_t>(in.tellg());
    if (len < 44) return out;
    in.seekg(0);
    std::vector<uint8_t> buf(len);
    in.read(reinterpret_cast<char*>(buf.data()), len);
    if (std::memcmp(buf.data(), "STR1", 4) != 0) return out;

    out.offset      = readF32(buf.data() + 4);
    out.radius      = readF32(buf.data() + 8);
    out.frontRadius = readF32(buf.data() + 12);
    out.rearZ       = readF32(buf.data() + 16);
    out.frontZ      = readF32(buf.data() + 20);
    out.tailZ       = readF32(buf.data() + 24);

    size_t cursor = 28;
    Mesh bodyMesh = buildStr1Mesh(buf.data(), buf.size(), cursor, paint);
    Mesh wheelMesh = buildStr1Mesh(buf.data(), buf.size(), cursor, paint);
    if (bodyMesh.vertexCount > 0) {
        out.body = LoadModelFromMesh(bodyMesh);
        if (wheelMesh.vertexCount > 0) out.wheel = LoadModelFromMesh(wheelMesh);
        out.loaded = true;
    }
    return out;
}

static inline void unloadStr1Car(Str1CarModel& m) {
    if (!m.loaded) return;
    if (m.body.meshCount > 0) UnloadModel(m.body);
    if (m.wheel.meshCount > 0) UnloadModel(m.wheel);
    m.loaded = false;
}
