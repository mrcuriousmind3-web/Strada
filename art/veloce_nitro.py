"""Generate real sculpted 3D volumetric Nitro exhaust flame meshes in Blender (.blend + .nfx).

Produces:
  - art/NitroFX.blend          (editable multi-layer exhaust flame scene)
  - public/models/fx/nitro.nfx (compact NFX1 binary mesh for custom GLSL plasma shader)

Model space (Blender): metres, origin at exhaust tip lip, +X right, -Y rear exhaust direction, +Z up.
Export transform (Three.js): (x, y, z) -> (x, z, -y), so flame streams cleanly along +Z rear.

Layers stored in vertex attribute `layer`:
  0 = inner supersonic Mach core (undulating teardrop spindle)
  1 = mid fluted plasma plume (12-lobe helical supersonic jet)
  2 = outer soft ionized gas sheath (billowing feathered wake)
  3 = Mach shock diamonds (4 biconvex harmonic pressure discs)
  4 = exhaust port afterburner glow collar

Usage (Blender 4.0+ / 5.x):
    blender -b --factory-startup --python-exit-code 1 --python art/veloce_nitro.py
"""
import math
import struct
from math import cos, sin, pi, tau, exp, sqrt
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Matrix

ROOT = Path(__file__).resolve().parents[1]


def clamp(x, a=0.0, b=1.0):
    return a if x < a else (b if x > b else x)


def smooth(a, b, x):
    t = clamp((x - a) / (b - a) if b != a else 0.0)
    return t * t * (3.0 - 2.0 * t)


def make_fx_mat(name, rgba, emission_strength=6.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = rgba
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = rgba
        if 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = rgba
            bsdf.inputs['Emission Strength'].default_value = emission_strength
        if 'Alpha' in bsdf.inputs:
            bsdf.inputs['Alpha'].default_value = rgba[3]
    return m


def build_loft_with_uv(name, rings, uvs_per_ring, mat, col, layer_id, cap_start=False, cap_end=False):
    """Build smooth outward-wound loft mesh storing explicit (u, v) UVs and layer ID."""
    verts = []
    uvs = []
    faces = []
    nr = len(rings)
    np_ = len(rings[0])
    for r_idx, ring in enumerate(rings):
        verts.extend(ring)
        uvs.extend(uvs_per_ring[r_idx])
    for r in range(nr - 1):
        a = r * np_
        b = (r + 1) * np_
        for i in range(np_):
            j = (i + 1) % np_
            # Outward winding around -Y axis
            faces.append((a + i, a + j, b + j, b + i))

    if cap_start:
        c0 = tuple(sum(p[k] for p in rings[0]) / np_ for k in range(3))
        idx0 = len(verts)
        verts.append(c0)
        uvs.append((0.5, 0.0))
        for i in range(np_):
            j = (i + 1) % np_
            faces.append((idx0, j, i))

    if cap_end:
        c1 = tuple(sum(p[k] for p in rings[-1]) / np_ for k in range(3))
        idx1 = len(verts)
        verts.append(c1)
        uvs.append((0.5, 1.0))
        base = (nr - 1) * np_
        for i in range(np_):
            j = (i + 1) % np_
            faces.append((idx1, base + i, base + j))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    uv_layer = mesh.uv_layers.new(name='UVMap')
    for poly in mesh.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            uv_layer.data[li].uv = uvs[vi]

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.update()

    ob = bpy.data.objects.new(name, mesh)
    ob['nfx_layer'] = layer_id
    ob.data.materials.append(mat)
    col.objects.link(ob)
    return ob


def build_plume(col):
    # Layer 0: Inner supersonic Mach core (pinched harmonic waists, length 1.18 m)
    m_core = make_fx_mat('00 · Mach Core', (0.88, 0.98, 1.0, 0.95), 14.0)
    rings, uvs = [], []
    ny, ns = 24, 24
    for r in range(ny):
        v = r / (ny - 1)
        y = -v * 1.18
        # Classic rocket exhaust pinched Mach nodes
        env = math.sin(min(1.0, v ** 0.58) * pi) ** 0.72
        pinch = 1.0 + 0.24 * math.cos(v * tau * 3.0) * (1.0 - v * 0.5)
        rad = max(0.004, 0.056 * env * pinch)
        ring, uv_r = [], []
        for i in range(ns):
            u = i / ns
            a = u * tau
            ring.append((rad * cos(a), y, rad * sin(a)))
            uv_r.append((u, v))
        rings.append(ring)
        uvs.append(uv_r)
    build_loft_with_uv('00 · Inner Mach Core', rings, uvs, m_core, col, 0, cap_start=True, cap_end=True)

    # Layer 1: Mid fluted plasma sheath (12-lobe helical flow, length 1.72 m)
    m_plasma = make_fx_mat('01 · Plasma Plume', (0.04, 0.86, 1.0, 0.72), 9.0)
    rings, uvs = [], []
    ny, ns = 28, 36
    for r in range(ny):
        v = r / (ny - 1)
        y = 0.01 - v * 1.73
        # Smooth bell expansion near port then graceful tail taper
        expand = smooth(0.0, 0.16, v)
        taper = (1.0 - v) ** 0.68
        base_r = 0.048 + 0.088 * expand * taper
        flute_amp = 0.012 * expand * (1.0 - 0.55 * v)
        twist = v * 1.85
        ring, uv_r = [], []
        for i in range(ns):
            u = i / ns
            a = u * tau
            ripple = 1.0 + 0.14 * math.cos(a * 6.0 + twist) + 0.07 * math.sin(a * 12.0 - twist * 1.7)
            rr = max(0.006, (base_r + flute_amp * math.sin(a * 12.0 + twist)) * ripple * (0.35 + 0.65 * taper))
            ring.append((rr * cos(a), y, rr * sin(a)))
            uv_r.append((u, v))
        rings.append(ring)
        uvs.append(uv_r)
    build_loft_with_uv('01 · Fluted Plasma Plume', rings, uvs, m_plasma, col, 1, cap_start=False, cap_end=True)

    # Layer 2: Outer soft ionized wake halo (billowing envelope, length 2.24 m)
    m_outer = make_fx_mat('02 · Ionized Wake', (0.28, 0.18, 0.96, 0.35), 4.5)
    rings, uvs = [], []
    ny, ns = 24, 32
    for r in range(ny):
        v = r / (ny - 1)
        y = 0.04 - v * 2.28
        bell = math.sin(min(1.0, v ** 0.62) * pi) ** 0.62
        swirl = 1.0 + 0.12 * math.cos(v * tau * 2.5)
        base_r = 0.056 + 0.165 * bell * swirl
        ring, uv_r = [], []
        for i in range(ns):
            u = i / ns
            a = u * tau
            wob = 1.0 + 0.09 * math.sin(a * 5.0 - v * 4.5) + 0.05 * math.cos(a * 9.0 + v * 6.0)
            rr = max(0.010, base_r * wob)
            ring.append((rr * cos(a), y, rr * sin(a)))
            uv_r.append((u, v))
        rings.append(ring)
        uvs.append(uv_r)
    build_loft_with_uv('02 · Outer Ionized Wake', rings, uvs, m_outer, col, 2, cap_start=False, cap_end=False)

    # Layer 3: 4 sculpted biconvex Mach shock diamonds along core axis
    m_diamond = make_fx_mat('03 · Shock Diamonds', (0.95, 1.0, 1.0, 0.95), 18.0)
    diamond_specs = [
        (0.16, 0.052, 0.14),
        (0.39, 0.044, 0.16),
        (0.64, 0.036, 0.15),
        (0.90, 0.026, 0.13),
    ]
    for di, (cy, max_r, length) in enumerate(diamond_specs):
        d_rings, d_uvs = [], []
        ny_d, ns_d = 7, 18
        for r in range(ny_d):
            tv = r / (ny_d - 1)
            # Diamond profile: sharpish nose & tail with slightly curved waist
            rad = max(0.002, max_r * (math.sin(tv * pi) ** 1.15))
            yy = -(cy + (tv - 0.5) * length)
            ring, uv_r = [], []
            for i in range(ns_d):
                u = i / ns_d
                a = u * tau
                ring.append((rad * cos(a), yy, rad * sin(a)))
                uv_r.append((u, clamp(cy / 1.18 + (tv - 0.5) * 0.12)))
            d_rings.append(ring)
            d_uvs.append(uv_r)
        build_loft_with_uv(f'03 · Shock Diamond {di}', d_rings, d_uvs, m_diamond, col, 3, cap_start=True, cap_end=True)

    # Layer 4: Exhaust port afterburner glow collar
    m_collar = make_fx_mat('04 · Afterburner Collar', (0.45, 0.95, 1.0, 0.9), 12.0)
    c_rings, c_uvs = [], []
    nr_c, ns_c = 10, 28
    major_r = 0.052
    minor_r = 0.014
    for r in range(nr_c):
        tv = r / (nr_c - 1)
        phi = tv * tau
        rr = major_r + minor_r * cos(phi)
        yy = -0.012 + minor_r * 1.45 * sin(phi)
        ring, uv_r = [], []
        for i in range(ns_c):
            u = i / ns_c
            a = u * tau
            ring.append((rr * cos(a), yy, rr * sin(a)))
            uv_r.append((u, 0.05 * (0.5 + 0.5 * sin(phi))))
        c_rings.append(ring)
        c_uvs.append(uv_r)
    build_loft_with_uv('04 · Afterburner Collar', c_rings, c_uvs, m_collar, col, 4, cap_start=False, cap_end=False)


def export_nfx(col, out_path):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    all_verts = []
    all_idx = []
    vert_offset = 0

    for ob in col.objects:
        if ob.type != 'MESH':
            continue
        o = ob.evaluated_get(deps)
        m = o.data
        m.calc_loop_triangles()
        if not len(m.loop_triangles):
            continue
        layer_id = int(ob.get('nfx_layer', 0))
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
        uv_data = np.empty(len(m.loops) * 2, np.float32)
        m.uv_layers['UVMap'].data.foreach_get('uv', uv_data)
        indices = np.empty(len(m.loop_triangles) * 3, np.int32)
        m.loop_triangles.foreach_get('loops', indices)

        p3 = pos.reshape(-1, 3)[vi]
        n3 = nos.reshape(-1, 3)
        u2 = uv_data.reshape(-1, 2)
        # Blender (x, y, z) -> Three.js (x, z, -y) so -Y rear becomes +Z rear
        p3_t = np.column_stack([p3[:, 0], p3[:, 2], -p3[:, 1]]).astype('<f4')
        n3_t = np.column_stack([n3[:, 0], n3[:, 2], -n3[:, 1]]).astype('<f4')
        layer_col = np.full((len(vi), 1), float(layer_id), dtype='<f4')
        packed = np.hstack([p3_t, n3_t, u2.astype('<f4'), layer_col])
        all_verts.append(packed)
        all_idx.append((indices + vert_offset).astype('<u4'))
        vert_offset += len(vi)

    v = np.vstack(all_verts).astype('<f4')
    idx = np.concatenate(all_idx).astype('<u4')
    # Compact stride: 9 float32 per vert = [px,py,pz, nx,ny,nz, u,v, layer]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    blob = struct.pack('<4sII', b'NFX1', len(v), len(idx)) + v.tobytes() + idx.tobytes()
    out_path.write_bytes(blob)
    print(f"Wrote {out_path.relative_to(ROOT)} ({len(blob):,} bytes, {len(v)} verts, {len(idx)//3} tris)", flush=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.context.preferences.filepaths.save_version = 0
    scene.unit_settings.system = 'METRIC'
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.name = 'Veloce · Nitro Exhaust Plume FX'

    col = bpy.data.collections.new('Nitro Exhaust Plume')
    scene.collection.children.link(col)
    build_plume(col)

    out_nfx = ROOT / 'public' / 'models' / 'fx' / 'nitro.nfx'
    export_nfx(col, out_nfx)

    blend_path = ROOT / 'art' / 'NitroFX.blend'
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
    print(f"Wrote {blend_path.relative_to(ROOT)}", flush=True)


if __name__ == '__main__':
    main()
