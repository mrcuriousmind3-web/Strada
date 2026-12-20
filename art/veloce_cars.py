"""Generate 5 distinct sculpted VELOCE car models in Blender (.blend) + STR1 (.car) format.

Combined with the 3 original Verona models in art/Verona.blend (cars 0, 1, 2),
this gives VELOCE 8 completely unique 3D car bodies and wheel designs.

Model space (Blender): metres, +X right, +Y forward (nose), +Z up.
Export transform (Three.js / STR1): (x, y, z) -> (x, z, -y), +Z rear.

Usage (Blender 4.0+ / 5.x):
    blender -b --factory-startup --python-exit-code 1 --python art/veloce_cars.py
Optional args after "--": car IDs (3 4 5 6 7), "no-ao" (skip BVH AO bake).
"""
import math
import struct
import sys
from pathlib import Path
from math import sin, cos, pi, tau, sqrt, exp

import bpy
import bmesh
import mathutils
from mathutils import Vector, Matrix
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SKIP_AO = 'no-ao' in ARGS

# Exact STR1 material finish ID order shared with src/motor.js & art/coachwork.py
MATS = [
    ('Lacquer',             (0.165, 0.200, 0.250), 0.84, 0.21),  # 0 PAINT
    ('Smoked crystal',      (0.012, 0.026, 0.037), 0.65, 0.09),  # 1 GLASS
    ('Satin black',         (0.008, 0.009, 0.012), 0.35, 0.34),  # 2 PIANO
    ('Ceramic',             (0.004, 0.005, 0.006), 0.15, 0.58),  # 3 DARK
    ('Billet',              (0.420, 0.440, 0.470), 0.92, 0.19),  # 4 SILVER
    ('Chrome',              (0.750, 0.750, 0.750), 1.00, 0.12),  # 5 CHROME
    ('Rubber',              (0.013, 0.013, 0.015), 0.08, 0.68),  # 6 TIRE
    ('Red lens',            (0.240, 0.002, 0.005), 0.51, 0.22),  # 7 RUBY
    ('Stop lamp',           (1.000, 0.012, 0.004), 0.05, 0.16),  # 8 STOP
    ('Tail lamp',           (1.000, 0.025, 0.006), 0.12, 0.20),  # 9 LED
    ('Running lamp',        (0.840, 0.940, 1.000), 0.15, 0.18),  # 10 WHITE
    ('Registration enamel', (0.780, 0.780, 0.740), 0.10, 0.38),  # 11 IVORY
    ('Cobalt',              (0.004, 0.045, 0.340), 0.14, 0.31),  # 12 BLUE
    ('Amber',               (1.000, 0.340, 0.008), 0.32, 0.19),  # 13 GOLD
    ('Carbon weave',        (0.026, 0.028, 0.032), 0.46, 0.28),  # 14 CARBON
    ('Forged graphite',     (0.062, 0.068, 0.078), 0.87, 0.25),  # 15 ALLOY
    ('Callipers',           (0.720, 0.020, 0.010), 0.45, 0.30),  # 16 RED
    ('Silencer',            (0.180, 0.180, 0.160), 0.80, 0.35),  # 17 STEEL
    ('Accent',              (0.045, 0.042, 0.040), 0.70, 0.32),  # 18 ACCENT
]
(PAINT, GLASS, PIANO, DARK, SILVER, CHROME, TIRE, RUBY, STOP, LED,
 WHITE, IVORY, BLUE, GOLD, CARBON, ALLOY, RED, STEEL, ACCENT) = range(len(MATS))


def clamp(x, a=0.0, b=1.0):
    return a if x < a else (b if x > b else x)


def mix(a, b, t):
    return a + (b - a) * t


def smooth(a, b, t):
    f = clamp((t - a) / (b - a) if b != a else 0.0)
    return f * f * (3.0 - 2.0 * f)


def spline(x, keys):
    """Smooth monotone-friendly cubic Hermite interpolation through (x, y) pairs."""
    if x <= keys[0][0]:
        return keys[0][1]
    if x >= keys[-1][0]:
        return keys[-1][1]
    for i in range(len(keys) - 1):
        x0, y0 = keys[i]
        x1, y1 = keys[i + 1]
        if x0 <= x <= x1:
            xa, ya = keys[max(0, i - 1)]
            xb, yb = keys[min(len(keys) - 1, i + 2)]
            d = x1 - x0
            t = (x - x0) / d
            m0 = (y1 - ya) / (x1 - xa) * d if x1 != xa else 0.0
            m1 = (yb - y0) / (xb - x0) * d if xb != x0 else 0.0
            t2 = t * t
            t3 = t2 * t
            return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1
    return keys[-1][1]


# ---------------------------------------------------------------------------
# 5 Completely Distinct Vehicle Specifications (cars 3..7)
# ---------------------------------------------------------------------------
SPECS = {
    3: {
        'slug': 'apex-gt3',
        'name': 'Apex GT3 RS',
        'plate': 'VX 968 RS',
        'paint_rgb': (0.86, 0.85, 0.82),  # Chalk porcelain
        'wheel_mat': ALLOY,
        'caliper_mat': RED,
        'nose': 2.28,
        'tail': -2.26,
        'axle_f': 1.29,
        'axle_r': -1.25,
        'hub': 0.865,
        'wf': 0.348,
        'wr': 0.358,
        'tire_w': 0.285,
        'rim_style': 'gt_split10',
        'style': 'gt3',
        'half_w': [(-2.26, 0.80), (-2.05, 0.96), (-1.45, 1.03), (-0.90, 0.97), (0.0, 0.93), (0.82, 0.98), (1.35, 1.01), (1.98, 0.91), (2.28, 0.68)],
        'belt_z': [(-2.26, 0.68), (-1.95, 0.84), (-1.25, 0.90), (-0.45, 0.84), (0.55, 0.78), (1.28, 0.74), (1.95, 0.52), (2.28, 0.34)],
        'deck_z': [(-2.26, 0.72), (-1.92, 0.88), (-1.25, 0.91), (-0.60, 0.88), (0.58, 0.79), (1.30, 0.71), (2.00, 0.44), (2.28, 0.31)],
        'bot_z':  [(-2.26, 0.24), (-1.85, 0.14), (1.85, 0.12), (2.28, 0.11)],
        'flare_f': 0.085,
        'flare_r': 0.115,
        'tumble': 0.24,
        'canopy': {'y0': -1.35, 'y1': 0.72, 'peak_y': -0.05, 'peak_z': 1.24, 'w_base': 0.80, 'w_top': 0.59},
    },
    4: {
        'slug': 'solstice-hyper',
        'name': 'Solstice Hyper X',
        'plate': 'VX 998 HX',
        'paint_rgb': (0.06, 0.22, 0.58),  # Riviera cobalt
        'wheel_mat': CARBON,
        'caliper_mat': GOLD,
        'nose': 2.38,
        'tail': -2.36,
        'axle_f': 1.39,
        'axle_r': -1.38,
        'hub': 0.90,
        'wf': 0.360,
        'wr': 0.372,
        'tire_w': 0.310,
        'rim_style': 'turbofan',
        'style': 'hyper',
        'half_w': [(-2.36, 0.84), (-2.05, 1.01), (-1.38, 1.06), (-0.75, 0.90), (0.0, 0.82), (0.78, 0.92), (1.42, 1.04), (2.08, 0.90), (2.38, 0.60)],
        'belt_z': [(-2.36, 0.62), (-1.92, 0.78), (-1.35, 0.88), (-0.62, 0.66), (0.10, 0.62), (0.80, 0.68), (1.42, 0.84), (2.05, 0.52), (2.38, 0.26)],
        'deck_z': [(-2.36, 0.54), (-1.95, 0.64), (-1.20, 0.70), (-0.50, 0.68), (0.60, 0.54), (1.35, 0.44), (2.05, 0.32), (2.38, 0.22)],
        'bot_z':  [(-2.36, 0.26), (-1.85, 0.11), (1.85, 0.10), (2.38, 0.09)],
        'flare_f': 0.13,
        'flare_r': 0.15,
        'tumble': 0.30,
        'canopy': {'y0': -1.18, 'y1': 0.98, 'peak_y': 0.14, 'peak_z': 1.09, 'w_base': 0.68, 'w_top': 0.46},
    },
    5: {
        'slug': 'delta-stratos',
        'name': 'Delta Stratos B',
        'plate': 'VX 848 GB',
        'paint_rgb': (0.94, 0.66, 0.06),  # Rally giallo
        'wheel_mat': WHITE,
        'caliper_mat': RED,
        'nose': 2.08,
        'tail': -2.02,
        'axle_f': 1.24,
        'axle_r': -1.25,
        'hub': 0.835,
        'wf': 0.336,
        'wr': 0.336,
        'tire_w': 0.255,
        'rim_style': 'rally_dish6',
        'style': 'rally',
        'half_w': [(-2.02, 0.86), (-1.80, 0.96), (-1.25, 0.99), (-0.70, 0.89), (0.0, 0.89), (0.72, 0.90), (1.24, 0.98), (1.82, 0.92), (2.08, 0.82)],
        'belt_z': [(-2.02, 0.82), (-1.70, 0.92), (-1.22, 0.95), (0.55, 0.88), (1.25, 0.86), (1.88, 0.72), (2.08, 0.62)],
        'deck_z': [(-2.02, 0.84), (-1.62, 0.95), (-1.10, 0.97), (0.62, 0.91), (1.28, 0.85), (1.92, 0.68), (2.08, 0.58)],
        'bot_z':  [(-2.02, 0.26), (-1.65, 0.20), (1.70, 0.19), (2.08, 0.20)],
        'flare_f': 0.11,
        'flare_r': 0.125,
        'tumble': 0.13,
        'canopy': {'y0': -1.78, 'y1': 0.74, 'peak_y': -0.42, 'peak_z': 1.38, 'w_base': 0.80, 'w_top': 0.64},
    },
    6: {
        'slug': 'barchetta-spyder',
        'name': 'Barchetta Spyder',
        'plate': 'VX 894 SP',
        'paint_rgb': (0.48, 0.05, 0.12),  # Barolo metallic
        'wheel_mat': SILVER,
        'caliper_mat': GOLD,
        'nose': 2.26,
        'tail': -2.22,
        'axle_f': 1.30,
        'axle_r': -1.24,
        'hub': 0.855,
        'wf': 0.346,
        'wr': 0.354,
        'tire_w': 0.275,
        'rim_style': 'star5',
        'style': 'spyder',
        'half_w': [(-2.22, 0.76), (-1.92, 0.94), (-1.24, 1.00), (-0.65, 0.94), (0.10, 0.92), (0.85, 0.96), (1.35, 0.99), (1.96, 0.88), (2.26, 0.62)],
        'belt_z': [(-2.22, 0.70), (-1.85, 0.85), (-1.22, 0.90), (-0.42, 0.80), (0.45, 0.80), (1.28, 0.78), (1.92, 0.58), (2.26, 0.38)],
        'deck_z': [(-2.22, 0.68), (-1.80, 0.83), (-1.15, 0.85), (-0.62, 0.72), (0.42, 0.78), (1.28, 0.76), (1.96, 0.52), (2.26, 0.34)],
        'bot_z':  [(-2.22, 0.24), (-1.75, 0.15), (1.80, 0.14), (2.26, 0.13)],
        'flare_f': 0.08,
        'flare_r': 0.105,
        'tumble': 0.22,
        'canopy': None,  # Open-cockpit speedster!
    },
    7: {
        'slug': 'kuro-drift',
        'name': 'Kuro Drift 84',
        'plate': 'VX 799 KD',
        'paint_rgb': (0.42, 0.14, 0.68),  # Midnight violet
        'wheel_mat': GOLD,
        'caliper_mat': RED,
        'nose': 2.22,
        'tail': -2.18,
        'axle_f': 1.24,
        'axle_r': -1.25,
        'hub': 0.865,
        'wf': 0.332,
        'wr': 0.338,
        'tire_w': 0.265,
        'rim_style': 'drift_dish5',
        'style': 'drift',
        'half_w': [(-2.18, 0.84), (-1.94, 0.94), (-1.25, 1.00), (-0.68, 0.90), (0.05, 0.89), (0.72, 0.91), (1.24, 0.99), (1.88, 0.90), (2.22, 0.78)],
        'belt_z': [(-2.18, 0.72), (-1.85, 0.84), (-1.22, 0.87), (0.50, 0.81), (1.24, 0.79), (1.92, 0.60), (2.22, 0.44)],
        'deck_z': [(-2.18, 0.70), (-1.80, 0.82), (-1.20, 0.85), (0.55, 0.82), (1.25, 0.79), (1.95, 0.56), (2.22, 0.40)],
        'bot_z':  [(-2.18, 0.22), (-1.75, 0.14), (1.80, 0.13), (2.22, 0.13)],
        'flare_f': 0.115,
        'flare_r': 0.135,
        'tumble': 0.14,
        'canopy': {'y0': -1.62, 'y1': 0.66, 'peak_y': -0.18, 'peak_z': 1.25, 'w_base': 0.78, 'w_top': 0.60},
    },
}


# ---------------------------------------------------------------------------
# Material & Mesh Helpers (Blender 4.0+ and 5.x compatible)
# ---------------------------------------------------------------------------
def make_materials(spec):
    cache = []
    for mid, (name, rgb, metal, rough) in enumerate(MATS):
        if mid == PAINT:
            rgb = spec['paint_rgb']
        mat = bpy.data.materials.new(f"{mid:02d} · {name}")
        mat['STR1 finish'] = mid
        mat.diffuse_color = (*rgb, 1.0)
        mat.metallic = metal
        mat.roughness = rough
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        if bsdf:
            bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
            bsdf.inputs['Metallic'].default_value = metal
            bsdf.inputs['Roughness'].default_value = rough
            if mid in (PAINT, GLASS, PIANO, RUBY):
                if 'Coat Weight' in bsdf.inputs:
                    bsdf.inputs['Coat Weight'].default_value = 0.72
                elif 'Clearcoat' in bsdf.inputs:
                    bsdf.inputs['Clearcoat'].default_value = 0.72
            if mid in (LED, WHITE, STOP) and 'Emission Color' in bsdf.inputs:
                bsdf.inputs['Emission Color'].default_value = (*rgb, 1.0)
                bsdf.inputs['Emission Strength'].default_value = 2.0 if mid != STOP else 0.7
        cache.append(mat)
    return cache


def new_collection(name, parent):
    c = bpy.data.collections.new(name)
    parent.children.link(c)
    return c


def add_mesh(name, verts, faces, mat_idx, col, mats, smooth_shade=True, recalc_normals=True):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces)
    if recalc_normals and len(m.polygons):
        bm = bmesh.new()
        bm.from_mesh(m)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(m)
        bm.free()
    if smooth_shade:
        m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    m.update()
    ob = bpy.data.objects.new(name, m)
    ob.data.materials.append(mats[mat_idx])
    col.objects.link(ob)
    return ob


def add_box(name, center, size, mat_idx, col, mats, rot=(0, 0, 0), bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    m.polygons.foreach_set('use_smooth', [bevel > 0.0] * len(m.polygons))
    m.update()
    ob = bpy.data.objects.new(name, m)
    ob.location = center
    ob.rotation_euler = rot
    ob.data.materials.append(mats[mat_idx])
    col.objects.link(ob)
    ob.matrix_world = Matrix.Translation(center) @ mathutils.Euler(rot, 'XYZ').to_matrix().to_4x4()
    # Bake transform into vertices for clean STR1 packet export
    m.transform(ob.matrix_world)
    ob.location = (0, 0, 0)
    ob.rotation_euler = (0, 0, 0)
    ob.matrix_world = Matrix.Identity(4)
    return ob


def add_cylinder(name, center, radius, depth, segments, mat_idx, col, mats, axis='Z', radius2=None):
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=r2,
        depth=depth,
    )
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    rot = {'X': (0, pi / 2, 0), 'Y': (pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    mat_t = Matrix.Translation(center) @ mathutils.Euler(rot, 'XYZ').to_matrix().to_4x4()
    m.transform(mat_t)
    m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    m.update()
    ob = bpy.data.objects.new(name, m)
    ob.data.materials.append(mats[mat_idx])
    col.objects.link(ob)
    return ob


def add_tube(name, center, r_outer, r_inner, depth, segments, mat_idx, col, mats, axis='Y'):
    """Hollow pipe / exhaust tip / barrel."""
    verts, faces = [], []
    half = depth * 0.5
    for r in (r_outer, r_inner):
        for y in (-half, half):
            for i in range(segments):
                a = tau * i / segments
                ca, sa = cos(a), sin(a)
                if axis == 'X':
                    verts.append((center[0] + y, center[1] + r * ca, center[2] + r * sa))
                elif axis == 'Y':
                    verts.append((center[0] + r * ca, center[1] + y, center[2] + r * sa))
                else:
                    verts.append((center[0] + r * ca, center[1] + r * sa, center[2] + y))
    n = segments
    for i in range(n):
        j = (i + 1) % n
        # Outer wall (outward normal)
        faces.append((i, n + i, n + j, j))
        # Inner wall (inward into bore)
        faces.append((2 * n + i, 2 * n + j, 3 * n + j, 3 * n + i))
        # Front lip
        faces.append((n + i, 3 * n + i, 3 * n + j, n + j))
        # Back lip
        faces.append((i, j, 2 * n + j, 2 * n + i))
    return add_mesh(name, verts, faces, mat_idx, col, mats, smooth_shade=True)


def loft_rings(name, rings, mat_idx, col, mats, cap_ends=True, smooth_shade=True):
    """Build closed lofted mesh from a list of equal-length 3D rings."""
    verts = []
    faces = []
    n_r = len(rings)
    n_p = len(rings[0])
    for ring in rings:
        verts.extend(ring)
    for r in range(n_r - 1):
        a = r * n_p
        b = (r + 1) * n_p
        for i in range(n_p):
            j = (i + 1) % n_p
            faces.append((a + i, b + i, b + j, a + j))
    if cap_ends and n_p >= 3:
        c0 = Vector((0, 0, 0))
        for p in rings[0]:
            c0 += Vector(p)
        c0 /= n_p
        idx0 = len(verts)
        verts.append(tuple(c0))
        for i in range(n_p):
            j = (i + 1) % n_p
            faces.append((idx0, i, j))
        c1 = Vector((0, 0, 0))
        for p in rings[-1]:
            c1 += Vector(p)
        c1 /= n_p
        idx1 = len(verts)
        verts.append(tuple(c1))
        base = (n_r - 1) * n_p
        for i in range(n_p):
            j = (i + 1) % n_p
            faces.append((idx1, base + j, base + i))
    return add_mesh(name, verts, faces, mat_idx, col, mats, smooth_shade=smooth_shade)


# ---------------------------------------------------------------------------
# Sculpted Car Body Shell + Wheel Wells
# ---------------------------------------------------------------------------
def arch_lift(y, axle_y, arch_r, base_z):
    dy = abs(y - axle_y)
    if dy >= arch_r:
        return base_z, 0.0
    h = sqrt(max(0.0, arch_r * arch_r - dy * dy))
    return max(base_z, h * 1.05 + 0.045), (h / arch_r)


def build_body_shell(spec, col, mats, lod):
    ny = 18 if lod else 34
    nu = 12 if lod else 20  # points per side of cross-section
    ys = [mix(spec['tail'], spec['nose'], i / (ny - 1)) for i in range(ny)]
    arch_rf = spec['wf'] + 0.068
    arch_rr = spec['wr'] + 0.072

    rings = []
    for y in ys:
        w = spline(y, spec['half_w'])
        belt = spline(y, spec['belt_z'])
        deck = spline(y, spec['deck_z'])
        bot = spline(y, spec['bot_z'])

        # Sculpted wheel arch cutouts + blistered fender flares
        zf, ff = arch_lift(y, spec['axle_f'], arch_rf, bot)
        zr, fr = arch_lift(y, spec['axle_r'], arch_rr, bot)
        arch_z = max(zf, zr)
        flare = max(ff * spec['flare_f'], fr * spec['flare_r'])
        taper_end = smooth(0.0, 0.24, min(y - spec['tail'], spec['nose'] - y))
        end_round = 0.72 + 0.28 * taper_end

        # Build symmetric closed cross-section clockwise from bottom center -> right -> deck center -> left
        pts = []
        # Bottom right floor to rocker / arch lip
        w_bot = w * (0.90 + 0.10 * taper_end)
        # Side curve parameters
        side_pts = []
        for j in range(nu):
            t = j / (nu - 1)
            if t < 0.22:
                # Underfloor rising toward sill edge
                u = t / 0.22
                x = mix(0.0, w_bot + flare * 0.25, u)
                z = mix(bot, arch_z, u ** 2.2)
            elif t < 0.68:
                # Door / fender bulge rising smoothly to beltline
                u = (t - 0.22) / 0.46
                bulge = sin(u * pi) * (0.045 + flare * 0.62)
                # Subtle hypercar side intake waist scallop
                if spec['style'] == 'hyper' and -0.95 < y < 0.78:
                    bulge -= 0.11 * smooth(-0.95, -0.35, y) * smooth(0.78, 0.15, y) * sin(u * pi)
                x = mix(w_bot + flare * 0.25, w * (1.0 - spec['tumble'] * 0.35) + flare * 0.35, u) + bulge
                z = mix(arch_z, belt, smooth(0.0, 1.0, u))
            else:
                # Shoulder rolling over to hood/rear deck
                u = (t - 0.68) / 0.32
                crown_w = w * (1.0 - spec['tumble'] * 0.35) + flare * 0.35
                x = mix(crown_w, 0.0, u)
                # Smooth sculpted crown profile (hypercar raised wheel-arch fenders!)
                dip = 0.0
                if spec['style'] == 'hyper':
                    dip = -0.17 * smooth(0.05, 0.48, u) * smooth(1.0, 0.55, u) * (ff + fr)
                z = mix(belt, deck, smooth(0.0, 1.0, u)) + 0.025 * sin(u * pi) * end_round + dip
            side_pts.append((x, y, z))

        # Assemble full loop: right side (bottom->top), then mirrored left side (top->bottom)
        pts.extend(side_pts)
        for p in reversed(side_pts[1:-1]):
            pts.append((-p[0], p[1], p[2]))
        rings.append(pts)

    loft_rings('00 · Body shell', rings, PAINT, col, mats, cap_ends=True, smooth_shade=True)

    # Dark flat undertray & inner wheel well tubs so gaps never show sky
    add_box('03 · Undertray', (0, (spec['nose'] + spec['tail']) * 0.5, 0.145),
            (spec['hub'] * 1.82, (spec['nose'] - spec['tail']) * 0.90, 0.045), DARK, col, mats)
    for ay, rr in ((spec['axle_f'], arch_rf - 0.025), (spec['axle_r'], arch_rr - 0.025)):
        for s in (-1, 1):
            add_cylinder(
                f'03 · Wheel arch liner {ay:.1f} {s}',
                (s * (spec['hub'] - 0.15), ay, rr * 0.72),
                rr * 0.92,
                0.38,
                14 if lod else 24,
                DARK,
                col,
                mats,
                axis='X',
            )


# ---------------------------------------------------------------------------
# Greenhouse / Canopy (Coupes & Rally) or Open Cockpit Tub (Barchetta Spyder)
# ---------------------------------------------------------------------------
def build_canopy(spec, col, mats, lod):
    c = spec['canopy']
    if c is None:
        build_open_cockpit(spec, col, mats, lod)
        return

    ny = 10 if lod else 18
    nu = 9 if lod else 16
    ys = [mix(c['y0'], c['y1'], i / (ny - 1)) for i in range(ny)]
    rings = []
    roof_rings = []
    for y in ys:
        u = (y - c['y0']) / (c['y1'] - c['y0'])
        base_z = spline(y, spec['deck_z']) - 0.025
        # Smooth greenhouse silhouette curve tailored per vehicle class
        if spec['style'] == 'rally':
            arch = sin(clamp(u) * pi) ** 0.42
        elif spec['style'] == 'drift':
            arch = smooth(0.0, 0.25, u) * smooth(1.0, 0.70, u)
            arch = max(arch, 0.0) ** 0.65
        elif spec['style'] == 'hyper':
            arch = sin(clamp(u) * pi) ** 0.85
        else:
            arch = sin(clamp(u) * pi) ** 0.68

        top_z = mix(base_z + 0.02, c['peak_z'], arch)
        end_t = sin(clamp(u) * pi) ** (0.35 if spec['style'] == 'rally' else 0.50)
        wb = c['w_base'] * (0.62 + 0.38 * end_t)
        wt = c['w_top'] * (0.52 + 0.48 * end_t)

        side_pts = []
        for j in range(nu):
            t = j / (nu - 1)
            x = mix(wb, 0.0, t ** 1.15)
            z = mix(base_z, top_z, sin(t * pi * 0.5) ** 0.82)
            side_pts.append((x, y, z))
        ring = side_pts + [(-p[0], p[1], p[2]) for p in reversed(side_pts[1:-1])]
        rings.append(ring)

        # Painted roof cap strip for GT3, Rally, Drift
        if spec['style'] in ('gt3', 'rally', 'drift') and 0.28 < u < 0.72:
            rx = wt * 0.92
            roof_rings.append([(-rx, y, top_z - 0.015), (0.0, y, top_z + 0.016), (rx, y, top_z - 0.015)])

    loft_rings('10 · Smoked canopy glass', rings, GLASS, col, mats, cap_ends=True, smooth_shade=True)

    if len(roof_rings) >= 2:
        verts, faces = [], []
        for r in roof_rings:
            verts.extend(r)
        for i in range(len(roof_rings) - 1):
            a, b = i * 3, (i + 1) * 3
            faces.append((a, b, b + 1, a + 1))
            faces.append((a + 1, b + 1, b + 2, a + 2))
        add_mesh('11 · Roof panel', verts, faces, PAINT, col, mats, smooth_shade=True, recalc_normals=False)

    # Side mirrors on sculpted stalks
    my = c['y1'] - 0.32
    mz = spline(my, spec['belt_z']) + 0.06
    for s in (-1, 1):
        add_box(f'14 · Mirror stalk {s}', (s * (c['w_base'] + 0.09), my, mz), (0.14, 0.045, 0.028), PIANO, col, mats, rot=(0, 0, s * -0.25))
        add_box(f'14 · Mirror housing {s}', (s * (c['w_base'] + 0.16), my - 0.01, mz + 0.025), (0.14, 0.11, 0.068), CARBON if spec['style'] in ('gt3', 'hyper') else PAINT, col, mats, bevel=0.018)


def build_open_cockpit(spec, col, mats, lod):
    # Dark sunken cockpit tub
    add_box('10 · Open cockpit tub', (0, -0.08, 0.62), (1.36, 1.24, 0.28), DARK, col, mats)
    # Sculpted leather bucket seats
    for s in (-1, 1):
        add_box(f'12 · Seat cushion {s}', (s * 0.36, -0.18, 0.68), (0.42, 0.44, 0.10), DARK, col, mats, bevel=0.025)
        add_box(f'12 · Seat back {s}', (s * 0.36, -0.39, 0.87), (0.40, 0.12, 0.44), DARK, col, mats, rot=(-0.22, 0, 0), bevel=0.025)
        # Twin sculpted Barchetta headrest aero humps / roll hoops
        hump_rings = []
        for i in range(6 if lod else 10):
            u = i / ((6 if lod else 10) - 1)
            hy = mix(-0.48, -1.62, u)
            hw = 0.24 * (1.0 - 0.55 * u)
            hh = mix(1.03, 0.83, u ** 0.72)
            base_z = spline(hy, spec['deck_z']) - 0.02
            hump_rings.append([
                (s * 0.36 - hw, hy, base_z),
                (s * 0.36 - hw * 0.55, hy, hh),
                (s * 0.36 + hw * 0.55, hy, hh),
                (s * 0.36 + hw, hy, base_z),
            ])
        loft_rings(f'11 · Headrest aero hump {s}', hump_rings, PAINT, col, mats, cap_ends=True)
        # Brushed aluminum roll hoop bar
        add_cylinder(f'12 · Roll hoop {s}', (s * 0.36, -0.45, 0.99), 0.026, 0.26, 12, CHROME, col, mats, axis='X')

    # Dashboard cowl & steering wheel
    add_box('12 · Dash cowl', (0, 0.40, 0.76), (1.30, 0.28, 0.18), PIANO, col, mats, bevel=0.03)
    add_tube('12 · Steering wheel', (-0.36, 0.20, 0.79), 0.155, 0.130, 0.032, 16, CARBON, col, mats, axis='Y')

    # Low frameless curved wrap-around speedster windscreen
    nu = 12 if lod else 20
    verts, faces = [], []
    for i in range(nu):
        u = (i / (nu - 1)) * 2.0 - 1.0
        x = u * 0.74
        y = 0.62 - 0.34 * (u * u)
        z0 = spline(y, spec['deck_z']) - 0.01
        z1 = z0 + mix(0.24, 0.11, abs(u) ** 1.3)
        verts.append((x, y, z0))
        verts.append((x, y - 0.15, z1))
    for i in range(nu - 1):
        a = i * 2
        faces.append((a, a + 1, a + 3, a + 2))
    add_mesh('10 · Speedster windscreen', verts, faces, GLASS, col, mats, smooth_shade=True, recalc_normals=False)

    # Classic chrome mirrors
    for s in (-1, 1):
        add_box(f'14 · Mirror {s}', (s * 0.94, 0.38, 0.85), (0.12, 0.09, 0.06), CHROME, col, mats, bevel=0.018)


# ---------------------------------------------------------------------------
# Lights, Grilles, Plates, Exhaust, Diffuser & Car-Specific Aero
# ---------------------------------------------------------------------------
def build_details(spec, col, mats, lod):
    st = spec['style']
    nose = spec['nose']
    tail = spec['tail']
    hw_n = spline(nose - 0.08, spec['half_w'])
    hw_t = spline(tail + 0.08, spec['half_w'])

    # --- Front intake grille & intercooler ---
    add_box('40 · Front intake recess', (0, nose - 0.05, 0.25), (hw_n * 1.48, 0.14, 0.18), DARK, col, mats)
    if st in ('drift', 'rally'):
        # Visible brushed aluminum intercooler core
        add_box('40 · Intercooler core', (0, nose - 0.03, 0.24), (hw_n * 0.92, 0.08, 0.14), SILVER, col, mats)

    # --- Front splitter & canards ---
    if st in ('gt3', 'hyper', 'drift'):
        sp_w = hw_n * 2.26 if st == 'hyper' else hw_n * 2.15
        sp_z = 0.105 if st == 'hyper' else 0.125
        add_box('41 · Front splitter', (0, nose + 0.06, sp_z), (sp_w, 0.36, 0.026), CARBON, col, mats, bevel=0.008)
        for s in (-1, 1):
            add_box(f'41 · Splitter endplate {s}', (s * sp_w * 0.5, nose + 0.04, sp_z + 0.055), (0.024, 0.28, 0.12), RED if st != 'hyper' else ACCENT, col, mats)
            add_box(f'41 · Canard {s}', (s * (hw_n + 0.04), nose - 0.28, 0.32), (0.14, 0.26, 0.018), CARBON, col, mats, rot=(0.24, s * -0.22, s * 0.22))

    # --- Side skirts ---
    skirt_z = 0.12 if st == 'hyper' else 0.14
    for s in (-1, 1):
        add_box(f'42 · Side skirt {s}', (s * (spec['hub'] + 0.075), 0.0, skirt_z), (0.14, (spec['axle_f'] - spec['axle_r']) * 0.72, 0.032), CARBON if st != 'spyder' else PIANO, col, mats)

    # --- Headlights (front = +Y in Blender, -Z in Three.js) ---
    for s in (-1, 1):
        hx = s * hw_n * 0.72
        hz = spline(nose - 0.22, spec['belt_z']) - 0.06
        if st == 'drift':
            # Classic 80s wedge pop-up headlight pods + bumper DRLs
            add_box(f'44 · Popup pod {s}', (hx, nose - 0.26, hz + 0.045), (0.28, 0.24, 0.075), PAINT, col, mats, rot=(0.12, 0, 0), bevel=0.012)
            add_box(f'44 · Popup lamp {s}', (hx, nose - 0.14, hz + 0.042), (0.22, 0.04, 0.05), WHITE, col, mats)
            add_box(f'44 · Corner marker {s}', (hx, nose - 0.02, 0.36), (0.28, 0.06, 0.05), GOLD, col, mats)
        elif st == 'rally':
            # Boxy twin rally lamps + 4-lamp circular rally pod bar on hood
            add_box(f'44 · Headlamp housing {s}', (hx, nose - 0.04, 0.50), (0.34, 0.09, 0.13), PIANO, col, mats)
            add_box(f'44 · Headlamp beam {s}', (hx, nose + 0.005, 0.50), (0.28, 0.03, 0.095), WHITE, col, mats)
        elif st == 'hyper':
            # Ultra-slim blade LED headlamps tucked cleanly inside sculpted aero fenders
            add_box(f'44 · Blade headlamp {s}', (s * hw_n * 0.56, nose - 0.34, 0.51), (0.11, 0.36, 0.036), WHITE, col, mats, rot=(0.30, 0, s * -0.14))
        else:
            add_box(f'44 · Headlamp housing {s}', (hx, nose - 0.14, hz + 0.01), (0.32, 0.22, 0.09), DARK, col, mats, rot=(0.24, 0, s * -0.18))
            add_box(f'44 · Headlamp projector {s}', (hx, nose - 0.08, hz + 0.01), (0.26, 0.12, 0.055), WHITE, col, mats, rot=(0.24, 0, s * -0.18))

    if st == 'rally':
        # 4-lamp iconic Group B rally pod bar across the front nose
        add_box('44 · Rally light bar', (0, nose - 0.26, 0.74), (0.86, 0.14, 0.10), CARBON, col, mats, bevel=0.015)
        for i in range(4):
            lx = -0.30 + i * 0.20
            add_cylinder(f'44 · Rally pod shell {i}', (lx, nose - 0.18, 0.75), 0.072, 0.08, 16, PIANO, col, mats, axis='Y')
            add_cylinder(f'44 · Rally pod glass {i}', (lx, nose - 0.135, 0.75), 0.060, 0.02, 16, WHITE, col, mats, axis='Y')

    # --- Taillights & rear light bar (rear = -Y in Blender, +Z in Three.js) ---
    tz = spline(tail + 0.12, spec['belt_z']) - 0.08
    if st in ('hyper', 'gt3', 'spyder'):
        # Razor full-width LED light blade + stop strip
        add_box('51 · Tail lens bar', (0, tail + 0.01, tz), (hw_t * 1.82, 0.06, 0.065), RUBY, col, mats, bevel=0.012)
        add_box('51 · Tail LED blade', (0, tail - 0.018, tz), (hw_t * 1.72, 0.022, 0.026), LED, col, mats)
        add_box('51 · Brake LED center', (0, tail - 0.022, tz + 0.028), (hw_t * 0.65, 0.018, 0.016), STOP, col, mats)
    else:
        for s in (-1, 1):
            add_box(f'51 · Tail block {s}', (s * hw_t * 0.68, tail + 0.01, tz), (0.42, 0.06, 0.13), RUBY, col, mats)
            add_box(f'51 · Tail glow {s}', (s * hw_t * 0.68, tail - 0.02, tz + 0.02), (0.36, 0.02, 0.045), LED, col, mats)
            add_box(f'51 · Stop glow {s}', (s * hw_t * 0.68, tail - 0.02, tz - 0.03), (0.28, 0.02, 0.035), STOP, col, mats)

    # Rear license plate
    pz = max(0.38, tz - 0.22)
    add_box('20 · Rear plate frame', (0, tail - 0.012, pz), (0.54, 0.018, 0.125), PIANO, col, mats)
    add_box('20 · Rear plate enamel', (0, tail - 0.022, pz), (0.51, 0.010, 0.108), IVORY, col, mats)
    add_box('20 · Euro plate strip', (-0.23, tail - 0.027, pz), (0.048, 0.008, 0.106), BLUE, col, mats)

    # --- Rear Diffuser & Strakes ---
    add_box('53 · Rear diffuser pan', (0, tail + 0.20, 0.19), (hw_t * 1.66, 0.42, 0.14), CARBON, col, mats)
    n_fins = 6 if st == 'hyper' else 4
    for i in range(n_fins):
        fx = mix(-hw_t * 0.68, hw_t * 0.68, i / (n_fins - 1))
        add_box(f'53 · Diffuser fin {i}', (fx, tail + 0.08, 0.20), (0.022, 0.34, 0.20), CARBON, col, mats)
    # FIA rain light in center of diffuser
    add_box('51 · FIA rain light', (0, tail - 0.02, 0.17), (0.09, 0.02, 0.065), STOP, col, mats)

    # --- Exhaust Pipes ---
    ex_y = tail + 0.02
    if st == 'hyper':
        # Quad high-mount exhaust cannons
        for sx in (-0.34, -0.18, 0.18, 0.34):
            add_tube(f'54 · Exhaust {sx:.2f}', (sx, ex_y, 0.48), 0.056, 0.042, 0.18, 16, STEEL, col, mats, axis='Y')
    elif st == 'gt3':
        # Center dual titanium pipes
        for sx in (-0.11, 0.11):
            add_tube(f'54 · Exhaust {sx:.2f}', (sx, ex_y, 0.26), 0.062, 0.046, 0.18, 16, STEEL, col, mats, axis='Y')
    elif st == 'drift':
        # Big angled JDM cannon on right + secondary tip
        add_tube('54 · Drift cannon', (0.48, ex_y - 0.04, 0.24), 0.072, 0.056, 0.24, 18, CHROME, col, mats, axis='Y')
    else:
        for sx in (-0.52, -0.40, 0.40, 0.52):
            add_tube(f'54 · Quad exhaust {sx:.2f}', (sx, ex_y, 0.25), 0.046, 0.036, 0.16, 14, CHROME, col, mats, axis='Y')

    # --- Car-Specific Iconic Aero & Body Features ---
    if st == 'gt3':
        build_rear_wing(col, mats, y=tail + 0.22, z=1.18, width=1.96, chord=0.34, accent=RED, swan=True, height=0.34)
        # Hood extractor vents & front fender louvers
        for s in (-1, 1):
            add_box(f'43 · Hood vent {s}', (s * 0.30, 1.32, spline(1.32, spec['deck_z']) + 0.005), (0.28, 0.42, 0.03), DARK, col, mats, rot=(-0.22, 0, 0))
            for k in range(3):
                add_box(f'43 · Fender louver {s}_{k}', (s * 0.84, 1.38 - k * 0.10, 0.78), (0.14, 0.05, 0.016), DARK, col, mats, rot=(0.2, 0, 0))

    elif st == 'hyper':
        build_rear_wing(col, mats, y=tail + 0.18, z=1.14, width=2.06, chord=0.38, accent=GOLD, swan=True, height=0.42)
        # LMP central dorsal shark-fin spine connecting canopy to wing
        fin_verts = [
            (-0.022, -0.58, 1.00), (0.022, -0.58, 1.00),
            (-0.022, tail + 0.24, 1.12), (0.022, tail + 0.24, 1.12),
            (-0.022, tail + 0.24, 0.68), (0.022, tail + 0.24, 0.68),
            (-0.022, -0.58, 0.70), (0.022, -0.58, 0.70),
        ]
        fin_faces = [(0, 1, 3, 2), (4, 5, 7, 6), (0, 2, 4, 6), (1, 7, 5, 3), (2, 3, 5, 4), (0, 6, 7, 1)]
        add_mesh('24 · LMP shark fin', fin_verts, fin_faces, CARBON, col, mats, smooth_shade=False)
        # Roof scoop snorkel seated flush on canopy
        add_box('24 · Airbox scoop', (0, -0.22, 1.06), (0.24, 0.42, 0.12), CARBON, col, mats, bevel=0.03)

    elif st == 'rally':
        # Roof air intake scoop seated flush on roof panel
        add_box('24 · Rally roof scoop', (0, 0.12, 1.36), (0.36, 0.48, 0.10), CARBON, col, mats, bevel=0.025)
        # Twin-plane rally hatch wing
        build_rear_wing(col, mats, y=tail + 0.24, z=1.34, width=1.68, chord=0.28, accent=WHITE, swan=False, height=0.18)
        build_rear_wing(col, mats, y=tail + 0.14, z=1.06, width=1.62, chord=0.22, accent=RED, swan=False, height=0.12)
        # Rally mud flaps behind all 4 wheels
        for ay in (spec['axle_f'], spec['axle_r']):
            for s in (-1, 1):
                add_box(f'42 · Mud flap {ay:.1f} {s}', (s * (spec['hub'] + 0.04), ay - 0.34, 0.19), (0.28, 0.018, 0.26), RED, col, mats)

    elif st == 'spyder':
        # Clean integrated ducktail lip
        add_box('24 · Ducktail lip', (0, tail + 0.10, spline(tail + 0.10, spec['deck_z']) + 0.05), (1.58, 0.20, 0.055), PAINT, col, mats, rot=(-0.28, 0, 0), bevel=0.018)

    elif st == 'drift':
        # Tall chassis-mounted drift wing
        build_rear_wing(col, mats, y=tail + 0.05, z=1.24, width=1.92, chord=0.31, accent=WHITE, swan=False, height=0.46)
        # Rear window louver slats
        for i in range(5):
            ly = -0.96 - i * 0.12
            lz = 1.15 - i * 0.068
            add_box(f'11 · Rear louver {i}', (0, ly, lz), (1.16, 0.10, 0.016), PIANO, col, mats, rot=(0.45, 0, 0))
        # Hood power bulge vent
        add_box('43 · Turbo hood bulge', (0, 1.18, spline(1.18, spec['deck_z']) + 0.03), (0.58, 0.72, 0.065), CARBON, col, mats, bevel=0.02)


def build_rear_wing(col, mats, y, z, width, chord, accent, swan=True, height=0.32):
    add_box('24 · Wing mainplane', (0, y, z), (width, chord, 0.036), CARBON, col, mats, rot=(-0.14, 0, 0), bevel=0.008)
    add_box('24 · Wing gurney flap', (0, y - chord * 0.45, z + 0.042), (width, 0.03, 0.04), accent, col, mats)
    for s in (-1, 1):
        add_box(f'24 · Wing endplate {s}', (s * (width * 0.5 + 0.012), y, z - 0.01), (0.024, chord * 1.24, 0.22), CARBON, col, mats, bevel=0.004)
        add_box(f'24 · Wing endplate stripe {s}', (s * (width * 0.5 + 0.018), y, z + 0.06), (0.018, chord * 1.05, 0.034), accent, col, mats)
        add_box(f'24 · Wing pylon {s}', (s * 0.38, y + (0.08 if swan else 0.0), z - height * 0.5), (0.034, 0.095, height), CARBON, col, mats, rot=(0.24 if swan else -0.10, 0, 0))


# ---------------------------------------------------------------------------
# Unique Sculpted Wheel Master (centered at origin, axle along X, outer face +X)
# ---------------------------------------------------------------------------
def build_wheel(spec, col, mats, lod):
    r = spec['wr']
    rim_r = r * 0.735
    w = spec['tire_w']
    segs = 20 if lod else 36
    hw = w * 0.5

    # Tyre profile torus
    prof = [
        (-hw * 0.88, rim_r),
        (-hw, rim_r + (r - rim_r) * 0.45),
        (-hw * 0.94, r - 0.016),
        (-hw * 0.72, r),
        (hw * 0.72, r),
        (hw * 0.94, r - 0.016),
        (hw, rim_r + (r - rim_r) * 0.45),
        (hw * 0.88, rim_r),
    ]
    rings = []
    for i in range(segs):
        a = tau * i / segs
        ca, sa = cos(a), sin(a)
        rings.append([(px, pr * ca, pr * sa) for px, pr in prof])
    # Wrap torus seam cleanly (mod indexing inside rings avoided by repeating first)
    rings.append(rings[0])
    # Tyre is a manifold closed torus when seam verts are welded; recalc ensures outward normals
    ob = loft_rings('30 · Tyre casing', rings, TIRE, col, mats, cap_ends=False, smooth_shade=True)

    # Outer forged alloy rim barrel + dish lip
    add_tube('31 · Rim barrel', (0, 0, 0), rim_r + 0.008, rim_r - 0.024, w * 0.88, segs, spec['wheel_mat'], col, mats, axis='X')
    lip_x = hw * 0.72 if spec['rim_style'] == 'drift_dish5' else hw * 0.76
    add_tube('31 · Outer lip', (lip_x, 0, 0), rim_r + 0.012, rim_r - 0.018, 0.055, segs, CHROME if spec['rim_style'] in ('drift_dish5', 'star5') else spec['wheel_mat'], col, mats, axis='X')

    # Brake rotor disc & hub bell
    add_cylinder('32 · Brake rotor', (hw * 0.14, 0, 0), rim_r * 0.76, 0.032, segs, STEEL, col, mats, axis='X')
    add_cylinder('33 · Rotor bell', (hw * 0.24, 0, 0), rim_r * 0.34, 0.06, 16, ALLOY, col, mats, axis='X')

    # Distinct spoke architectures
    spoke_x = hw * 0.44 if spec['rim_style'] == 'drift_dish5' else hw * 0.68
    st = spec['rim_style']
    if st == 'turbofan':
        # Solid aero LMP turbofan disc with radial cooling vanes
        add_cylinder('31 · Turbofan cover', (spoke_x + 0.02, 0, 0), rim_r * 0.88, 0.035, segs, CARBON, col, mats, axis='X')
        for i in range(12):
            a = tau * i / 12
            add_box(f'31 · Aero vane {i}', (spoke_x + 0.038, (rim_r * 0.52) * cos(a), (rim_r * 0.52) * sin(a)), (0.014, rim_r * 0.56, 0.028), GOLD, col, mats, rot=(a, 0, 0))
    elif st == 'gt_split10':
        for i in range(5):
            a0 = tau * i / 5
            for off in (-0.11, 0.11):
                a = a0 + off
                add_box(f'31 · Split spoke {i}_{off}', (spoke_x, (rim_r * 0.48) * cos(a), (rim_r * 0.48) * sin(a)), (0.032, rim_r * 0.86, 0.030), spec['wheel_mat'], col, mats, rot=(a + off * 0.9, 0, 0))
    elif st == 'rally_dish6':
        add_cylinder('31 · Rally disc base', (spoke_x - 0.03, 0, 0), rim_r * 0.52, 0.04, 20, spec['wheel_mat'], col, mats, axis='X')
        for i in range(6):
            a = tau * i / 6
            add_box(f'31 · Rally spoke {i}', (spoke_x, (rim_r * 0.50) * cos(a), (rim_r * 0.50) * sin(a)), (0.042, rim_r * 0.82, 0.072), spec['wheel_mat'], col, mats, rot=(a, 0, 0))
    elif st == 'star5':
        for i in range(5):
            a = tau * i / 5
            add_box(f'31 · Star spoke {i}', (spoke_x, (rim_r * 0.48) * cos(a), (rim_r * 0.48) * sin(a)), (0.036, rim_r * 0.88, 0.056), spec['wheel_mat'], col, mats, rot=(a, 0, 0))
    else:  # drift_dish5
        for i in range(5):
            a = tau * i / 5
            add_box(f'31 · Drift spoke {i}', (spoke_x, (rim_r * 0.46) * cos(a), (rim_r * 0.46) * sin(a)), (0.038, rim_r * 0.84, 0.068), spec['wheel_mat'], col, mats, rot=(a, 0, 0))

    # Center-lock nut
    add_cylinder('34 · Center lock', (spoke_x + 0.035, 0, 0), 0.052, 0.045, 12, spec['caliper_mat'], col, mats, axis='X')


# ---------------------------------------------------------------------------
# STR1 Packet Exporter + AO Baker (Blender 4.0 / 4.1+ / 5.x safe)
# ---------------------------------------------------------------------------
def bake_ao(pos, norm, idx, material, lod):
    if SKIP_AO or lod:
        # Fast analytical vertical ground contact occlusion
        z = pos[:, 1]  # Y is up in Three.js export space
        ao = np.clip(0.46 + 0.56 * np.clip(z / 0.85, 0.0, 1.0), 0.42, 1.0)
        ao = np.where(material == DARK, ao * 0.72, ao)
        return np.rint(ao * 255).astype(np.uint8)
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromPolygons(pos.tolist(), idx.reshape(-1, 3).tolist(), all_triangles=True)
    total = 20
    rays = []
    for i in range(total):
        h = 2.0 * (i + 0.5) / total - 1.0
        a = 2.39996323 * i
        s = sqrt(max(0.0, 1.0 - h * h))
        rays.append(Vector((s * cos(a), s * sin(a), h)))
    out = np.empty(len(pos), dtype=np.uint8)
    for k, (p, n, mid) in enumerate(zip(pos.tolist(), norm.tolist(), material.tolist())):
        nv = Vector(n)
        pv = Vector(p) + nv * 0.002
        ocl = 0.0
        for ray in rays:
            dp = nv.dot(ray)
            if dp <= 0.0:
                continue
            hit = tree.ray_cast(pv, ray, 0.32)[3]
            if hit is not None:
                ocl += dp * min(1.0, 1.05 - hit * 3.1)
        floor_ao = 0.42 if mid in (PAINT, GLASS) else 0.18
        out[k] = int(round(255 * clamp(1.0 - ocl * 3.2 / total, floor_ao, 1.0)))
    return out


def export_group(group, mats, lod):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    av, ai = [], []
    offset = 0
    for ob in group.objects:
        if ob.type != 'MESH':
            continue
        o = ob.evaluated_get(deps)
        m = o.data
        m.calc_loop_triangles()
        if not len(m.loop_triangles):
            continue
        pos = np.empty(len(m.vertices) * 3, np.float32)
        m.vertices.foreach_get('co', pos)
        vi = np.empty(len(m.loops), np.int32)
        m.loops.foreach_get('vertex_index', vi)
        nos = np.empty(len(m.loops) * 3, np.float32)
        if hasattr(m, 'corner_normals'):
            m.corner_normals.foreach_get('vector', nos)
        else:
            m.calc_normals_split()
            m.loops.foreach_get('normal', nos)
        indices = np.empty(len(m.loop_triangles) * 3, np.int32)
        m.loop_triangles.foreach_get('loops', indices)
        mat_id = mats.index(ob.data.materials[0])
        vertex = np.concatenate([
            pos.reshape(-1, 3)[vi],
            nos.reshape(-1, 3),
            np.full((len(vi), 1), mat_id, np.float32),
        ], axis=1)
        av.append(vertex)
        ai.append(indices + offset)
        offset += len(vi)

    v, inv = np.unique(np.round(np.vstack(av), 6), axis=0, return_inverse=True)
    indices = inv.ravel()[np.concatenate(ai)].astype('<u4')
    # Blender (X right, +Y front, +Z up) -> Three.js (X right, +Y up, +Z rear)
    v = v[:, [0, 2, 1, 3, 5, 4, 6]].copy()
    v[:, 2] *= -1.0
    v[:, 5] *= -1.0

    # Clamp safely into int16 quantized grid (max +/-2.73 m at 12000 units/m)
    packed = np.zeros((len(v), 8), dtype='<i2')
    packed[:, :3] = np.clip(np.round(v[:, :3] * 12000.0), -32767, 32767)
    packed[:, 3:6] = np.clip(np.round(v[:, 3:6] * 32000.0), -32767, 32767)

    tri = indices.reshape(-1, 3)
    xyz = packed[tri, :3].astype(np.float32)
    area = np.cross(xyz[:, 1] - xyz[:, 0], xyz[:, 2] - xyz[:, 0])
    keep = np.any(area != 0, axis=1)
    flip = np.sum(area * np.sum(v[tri, 3:6], axis=1), axis=1) < 0
    tri[flip] = tri[flip][:, ::-1]

    used, first, slots = np.unique(tri[keep].ravel(), return_index=True, return_inverse=True)
    order = np.argsort(first)
    remap = np.empty(len(order), dtype='<u4')
    remap[order] = np.arange(len(order))
    indices = remap[slots.ravel()]
    v = v[used[order]]
    packed = packed[used[order]]
    packed[:, 6] = v[:, 6].astype('<i2')
    packed[:, 7] = bake_ao(v[:, :3], v[:, 3:6], indices, packed[:, 6], lod)
    print(f"  {group.name}: {len(v)} verts, {len(indices) // 3} tris", flush=True)
    return struct.pack('<II', len(v), len(indices)) + packed.tobytes() + indices.tobytes()


def assemble_blend_car(root, body_col, wheels_col, spec):
    """Add 4 positioned wheel instances + metadata so .blend files open cleanly in Blender."""
    for ob in list(wheels_col.objects):
        ob.hide_viewport = True
        ob.hide_render = True
    src = list(wheels_col.objects)
    for ay, wr in ((spec['axle_r'], spec['wr']), (spec['axle_f'], spec['wf'])):
        for s in (-1, 1):
            label = ('Rear' if ay < 0 else 'Front') + (' L' if s < 0 else ' R')
            g = new_collection(f"{spec['name']} · {label}", root)
            rot = Matrix.Rotation(0 if s > 0 else pi, 4, 'Z')
            sc = Matrix.Diagonal((1.0, wr / spec['wr'], wr / spec['wr'], 1.0))
            xf = Matrix.Translation((s * spec['hub'], ay, wr)) @ rot @ sc
            for ob in src:
                dup = ob.copy()
                dup.hide_viewport = False
                dup.hide_render = False
                dup.matrix_world = xf
                g.objects.link(dup)


def configure_scene_shading(scene):
    scene.unit_settings.system = 'METRIC'
    scene.render.engine = 'BLENDER_WORKBENCH'
    if hasattr(scene, 'display'):
        scene.display.shading.color_type = 'MATERIAL'
        scene.display.shading.show_cavity = True


def build_car(car_id, save_individual=True):
    spec = SPECS[car_id]
    print(f"\n=== Building car {car_id}: {spec['name']} ===", flush=True)
    out_dir = ROOT / 'public' / 'models' / 'cars'
    blend_dir = ROOT / 'art' / 'cars'
    out_dir.mkdir(parents=True, exist_ok=True)
    blend_dir.mkdir(parents=True, exist_ok=True)

    for lod in (True, False):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        bpy.context.preferences.filepaths.save_version = 0
        configure_scene_shading(scene)
        scene.name = f"Veloce · {spec['name']}"

        mats = make_materials(spec)
        root = new_collection(spec['name'], scene.collection)
        body_col = new_collection('Body', root)
        wheels_col = new_collection('Wheel master', root)

        build_body_shell(spec, body_col, mats, lod)
        build_canopy(spec, body_col, mats, lod)
        build_details(spec, body_col, mats, lod)
        build_wheel(spec, wheels_col, mats, lod)

        header = struct.pack(
            '<4s6f',
            b'STR1',
            spec['hub'],
            spec['wr'],
            spec['wf'],
            -spec['axle_r'],
            -spec['axle_f'],
            -spec['tail'],
        )
        data = header + export_group(body_col, mats, lod) + export_group(wheels_col, mats, lod)
        car_path = out_dir / (f"{car_id}{'-lite' if lod else ''}.car")
        car_path.write_bytes(data)
        print(f"  Wrote {car_path.relative_to(ROOT)} ({len(data):,} bytes)", flush=True)

        if not lod and save_individual:
            assemble_blend_car(root, body_col, wheels_col, spec)
            blend_path = blend_dir / f"{spec['slug']}.blend"
            bpy.context.view_layer.update()
            bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
            print(f"  Wrote {blend_path.relative_to(ROOT)}", flush=True)


def build_combined_fleet(ids):
    """Save all newly generated cars side by side in art/VeloceFleet.blend."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.context.preferences.filepaths.save_version = 0
    configure_scene_shading(scene)
    scene.name = 'Veloce · 5 Custom Cars Fleet'
    spacing = 3.2
    for idx, car_id in enumerate(ids):
        spec = SPECS[car_id]
        blend_path = ROOT / 'art' / 'cars' / f"{spec['slug']}.blend"
        if not blend_path.exists():
            continue
        with bpy.data.libraries.load(str(blend_path), link=False) as (src, dst):
            dst.collections = [spec['name']]
        for coll in dst.collections:
            if coll is None:
                continue
            scene.collection.children.link(coll)
            dx = (idx - (len(ids) - 1) * 0.5) * spacing
            for ob in coll.all_objects:
                if ob.parent is None:
                    ob.location.x += dx
    fleet_path = ROOT / 'art' / 'VeloceFleet.blend'
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(fleet_path), compress=True)
    print(f"Wrote {fleet_path.relative_to(ROOT)}", flush=True)


def main():
    ids = sorted({int(a) for a in ARGS if a.isdigit() and int(a) in SPECS}) or sorted(SPECS.keys())
    for car_id in ids:
        build_car(car_id, save_individual=True)
    build_combined_fleet(ids)


if __name__ == '__main__':
    main()
