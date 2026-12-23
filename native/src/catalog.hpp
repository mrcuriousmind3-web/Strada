#pragma once
#include <string>
#include <vector>

struct CarSpec {
    int id;
    const char* name;
    const char* brand;
    const char* cls;
    int pi;
    int powerHp;
    float maxSpeedKmh;
    float grip;
    float corner;
    float turboPower;
    float turboTopBonusKmh;
    float hoverHeight;
    const char* modelRelPath;
    unsigned char paintR, paintG, paintB;
    float pitchBaseHz;
    bool isHover;
};

static const std::vector<CarSpec> kCatalog = {
    { 0,  "Corsa 6S",             "Verona",    "S1", 862,  518, 305.0f, 1.08f, 11.2f, 1.38f, 40.0f, 0.00f, "models/0.car",      214,  48,  48, 54.0f, false },
    { 1,  "Falco R",              "Verona",    "S2", 942,  702, 335.0f, 1.16f, 12.4f, 1.44f, 45.0f, 0.00f, "models/1.car",      236, 174,  28, 70.0f, false },
    { 2,  "Strale 82",            "Verona",    "A",  785,  362, 278.0f, 0.98f, 10.1f, 1.48f, 42.0f, 0.00f, "models/2.car",      228, 232, 238, 48.0f, false },
    { 3,  "Apex GT3 RS",          "Veloce",    "S2", 968,  690, 338.0f, 1.24f, 13.4f, 1.48f, 48.0f, 0.00f, "models/cars/3.car",  42, 132, 255, 64.0f, false },
    { 4,  "Solstice Hyper X",     "Veloce",    "X",  998,  980, 382.0f, 1.32f, 14.2f, 1.62f, 58.0f, 0.00f, "models/cars/4.car",  38, 224, 176, 76.0f, false },
    { 5,  "Delta Stratos B",      "Veloce",    "S1", 848,  540, 298.0f, 1.19f, 12.6f, 1.54f, 44.0f, 0.00f, "models/cars/5.car", 240,  96,  38, 52.0f, false },
    { 6,  "Barchetta Spyder",     "Veloce",    "S1", 894,  615, 322.0f, 1.13f, 12.0f, 1.44f, 46.0f, 0.00f, "models/cars/6.car", 180,  72, 245, 58.0f, false },
    { 7,  "Kuro Drift 84",        "Veloce",    "A",  799,  485, 292.0f, 0.94f, 10.6f, 1.58f, 48.0f, 0.00f, "models/cars/7.car",  44,  48,  58, 50.0f, false },
    { 8,  "Tachyon Tartarus",     "RAESR",     "X",  999, 1250, 396.0f, 1.44f, 16.0f, 1.65f, 62.0f, 0.00f, "models/cars/8.car",  32, 214, 240, 92.0f, false },
    { 9,  "Skymaster Remastered", "Berchtold", "X",  988,  940, 356.0f, 1.46f, 16.2f, 1.58f, 54.0f, 0.28f, "models/cars/9.car", 120, 232, 255, 84.0f, true  },
    { 10, "Devel Sixteen",        "Devel",     "X",  995, 1650, 440.0f, 1.04f, 10.8f, 1.68f, 70.0f, 0.00f, "models/cars/10.car",230,  38,  72, 88.0f, false },
    { 11, "Monza Stradale",       "Veloce",    "S1", 865,  560, 314.0f, 1.14f, 12.2f, 1.46f, 42.0f, 0.00f, "models/cars/11.car",198,  28,  44, 56.0f, false },
};
