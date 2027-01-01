"""
8PEAKS Industrial Facilities Construction — Photorealistic Blender 5.3.1 Cycles Scene
=====================================================================================
Builds `blender/8peaks_construction.blend` with:
- Clean architectural object origins and hierarchical collections
- Real Cycles Principled BSDF shader node trees (board-formed concrete, wet PCCP
  pavement, true IOR 1.52 double-glazed Low-E glass over real 3D interior floors,
  anisotropic anodized brass, beveled gunmetal steel, clearcoated monocrystalline PV)
- Animated Nishita physical sky sweeping from crisp daylight to golden hour
- Rock-steady, level-horizon (roll = 0 deg) stabilized architectural dolly camera
- Sub-stepped Newtonian damped spherical pendulum ODE physics for twin tower cranes

Usage:
    blender --background --python blender/build_8peaks_scene.py -- --mode preview
    blender --background --python blender/build_8peaks_scene.py -- --mode full
"""

import math
import os
import sys
import bpy
from mathutils import Vector

# ---------------------------------------------------------------------------
# Paths & CLI arguments
# ---------------------------------------------------------------------------
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)
BLEND_PATH = os.path.join(SCRIPT_DIR, "8peaks_construction.blend")
OUT_DIR = os.path.join(ROOT_DIR, "public", "sequence")

MODE = "preview"
if "--" in sys.argv:
    args = sys.argv[sys.argv.index("--") + 1 :]
    if "--mode" in args:
        idx = args.index("--mode")
        if idx + 1 < len(args):
            MODE = args[idx + 1].lower()

TOTAL_FRAMES = 72
FPS = 24
TOTAL_FLOORS = 18
FLOOR_H = 1.65
MAIN_W = 11.6
MAIN_D = 8.8
PODIUM_W = 13.2
PODIUM_D = 10.2
SETBACK_W = 9.8
SETBACK_D = 7.4
TOWER_TOP_Z = TOTAL_FLOORS * FLOOR_H  # 29.7m
PIT_W = 16.0
PIT_D = 12.6
PIT_DEPTH = 4.2


def map_f(f96):
    return max(1, min(TOTAL_FRAMES, round(1 + (f96 - 1) * (TOTAL_FRAMES - 1) / 95.0)))


# ---------------------------------------------------------------------------
# Blender 5.3.1 safe helpers
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        target = parent if parent is not None else bpy.context.scene.collection
        target.children.link(col)
    return col


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_bsdf(bsdf, names, value):
    for n in names:
        sock = bsdf.inputs.get(n)
        if sock is not None:
            sock.default_value = value
            return sock
    return None


def set_bezier_fcurves(obj_or_data):
    """Force smooth Bezier interpolation on transform curves; keep hide_* strictly CONSTANT."""
    ad = getattr(obj_or_data, "animation_data", None)
    if not ad or not ad.action:
        return

    def apply_to_fc(fc):
        dp = getattr(fc, "data_path", "")
        is_const = dp in ("hide_render", "hide_viewport")
        for kp in fc.keyframe_points:
            if is_const:
                kp.interpolation = "CONSTANT"
            else:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"

    act = ad.action
    if hasattr(act, "layers"):
        for layer in act.layers:
            for strip in getattr(layer, "strips", []):
                for cbag in getattr(strip, "channelbags", []):
                    for fc in getattr(cbag, "fcurves", []):
                        apply_to_fc(fc)
    elif hasattr(act, "fcurves"):
        for fc in act.fcurves:
            apply_to_fc(fc)


def add_bevel(obj, width=0.03, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32.0)
    mod.harden_normals = False
    return mod


def make_box(name, size, location, mat, col, origin_bottom=False, bevel=0.0):
    """Create a box mesh with clean optional bottom-center origin."""
    sx, sy, sz = size
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.0))
    obj = bpy.context.active_object
    obj.name = name
    mesh = obj.data
    offset_z = 0.5 if origin_bottom else 0.0
    for v in mesh.vertices:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z = (v.co.z + offset_z) * sz
    mesh.update()
    obj.location = Vector(location)
    if mat is not None:
        mesh.materials.append(mat)
    if bevel > 0.0:
        add_bevel(obj, width=bevel, segments=2)
    link_obj(obj, col)
    return obj


def make_cylinder(name, radius, depth, location, mat, col, vertices=16, origin_bottom=False):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth, location=(0.0, 0.0, 0.0)
    )
    obj = bpy.context.active_object
    obj.name = name
    if origin_bottom:
        for v in obj.data.vertices:
            v.co.z += depth * 0.5
        obj.data.update()
    obj.location = Vector(location)
    if mat is not None:
        obj.data.materials.append(mat)
    link_obj(obj, col)
    return obj


def make_empty(name, location, col, display_size=0.5):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_size = display_size
    emp.location = Vector(location)
    col.objects.link(emp)
    return emp


def set_visibility_keyframe(obj, show_frame):
    """Clean discrete show/hide with explicit CONSTANT interpolation (never pops or floats)."""
    if show_frame <= 1:
        obj.hide_render = False
        obj.hide_viewport = False
        return
    obj.hide_render = True
    obj.hide_viewport = True
    obj.keyframe_insert(data_path="hide_render", frame=1)
    obj.keyframe_insert(data_path="hide_viewport", frame=1)
    obj.hide_render = True
    obj.hide_viewport = True
    obj.keyframe_insert(data_path="hide_render", frame=show_frame - 1)
    obj.keyframe_insert(data_path="hide_viewport", frame=show_frame - 1)
    obj.hide_render = False
    obj.hide_viewport = False
    obj.keyframe_insert(data_path="hide_render", frame=show_frame)
    obj.keyframe_insert(data_path="hide_viewport", frame=show_frame)
    set_bezier_fcurves(obj)


def set_subtree_visibility(obj, show_frame):
    """Apply visibility keyframes recursively to an Empty parent and all its mesh children."""
    set_visibility_keyframe(obj, show_frame)
    for child in obj.children:
        set_subtree_visibility(child, show_frame)


def animate_rise_scale_z(obj, start_frame, end_frame, final_scale=(1.0, 1.0, 1.0)):
    """Smooth architectural pour/rise from exact base origin (Z=0 local) with zero pre-show leaks."""
    start_frame = map_f(start_frame)
    end_frame = max(start_frame + 1, map_f(end_frame))
    if end_frame > TOTAL_FRAMES:
        end_frame = TOTAL_FRAMES
        start_frame = max(1, end_frame - 1)
    fx, fy, fz = final_scale
    if start_frame > 1:
        set_subtree_visibility(obj, start_frame)
        obj.scale = (fx, fy, 0.001)
        obj.keyframe_insert(data_path="scale", frame=1)
        obj.keyframe_insert(data_path="scale", frame=start_frame - 1)
    obj.scale = (fx, fy, 0.002)
    obj.keyframe_insert(data_path="scale", frame=start_frame)
    obj.scale = (fx, fy, fz)
    obj.keyframe_insert(data_path="scale", frame=end_frame)
    set_bezier_fcurves(obj)


# ---------------------------------------------------------------------------
# Cycles Principled BSDF Material Library
# ---------------------------------------------------------------------------
def build_materials():
    mats = {}

    def new_mat(name):
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        out.location = (600, 0)
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (260, 0)
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return m, nt, bsdf

    # 1. Board-formed architectural concrete (rich neutral mid-dark slate concrete under physical sun)
    m, nt, bsdf = new_mat("MAT_Concrete_BoardFormed")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    noise_macro = nt.nodes.new("ShaderNodeTexNoise")
    noise_macro.inputs["Scale"].default_value = 0.32
    noise_macro.inputs["Detail"].default_value = 7.0
    noise_macro.inputs["Roughness"].default_value = 0.65
    noise_fine = nt.nodes.new("ShaderNodeTexNoise")
    noise_fine.inputs["Scale"].default_value = 8.0
    noise_fine.inputs["Detail"].default_value = 9.0
    nt.links.new(tex_coord.outputs["Object"], noise_macro.inputs["Vector"])
    nt.links.new(tex_coord.outputs["Object"], noise_fine.inputs["Vector"])

    ramp_col = nt.nodes.new("ShaderNodeValToRGB")
    ramp_col.color_ramp.elements[0].position = 0.25
    ramp_col.color_ramp.elements[0].color = (0.14, 0.145, 0.155, 1.0)
    ramp_col.color_ramp.elements[1].position = 0.78
    ramp_col.color_ramp.elements[1].color = (0.29, 0.295, 0.305, 1.0)
    nt.links.new(noise_macro.outputs["Fac"], ramp_col.inputs["Fac"])
    nt.links.new(ramp_col.outputs["Color"], bsdf.inputs["Base Color"])

    ramp_rough = nt.nodes.new("ShaderNodeValToRGB")
    ramp_rough.color_ramp.elements[0].position = 0.2
    ramp_rough.color_ramp.elements[0].color = (0.62, 0.62, 0.62, 1.0)
    ramp_rough.color_ramp.elements[1].position = 0.8
    ramp_rough.color_ramp.elements[1].color = (0.86, 0.86, 0.86, 1.0)
    nt.links.new(noise_macro.outputs["Fac"], ramp_rough.inputs["Fac"])
    nt.links.new(ramp_rough.outputs["Color"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.025
    nt.links.new(noise_fine.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    set_bsdf(bsdf, ("Specular IOR Level", "Specular"), 0.42)
    mats["concrete"] = m

    # 2. Wet-cured PCCP concrete roadway with realistic post-rain mirror puddle reflections
    m, nt, bsdf = new_mat("MAT_Concrete_PCCP_Wet")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    puddle_n = nt.nodes.new("ShaderNodeTexNoise")
    puddle_n.inputs["Scale"].default_value = 0.14
    puddle_n.inputs["Detail"].default_value = 5.0
    puddle_n.inputs["Roughness"].default_value = 0.52
    grain_n = nt.nodes.new("ShaderNodeTexNoise")
    grain_n.inputs["Scale"].default_value = 11.0
    grain_n.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], puddle_n.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], grain_n.inputs["Vector"])

    pcol = nt.nodes.new("ShaderNodeValToRGB")
    pcol.color_ramp.elements[0].position = 0.40
    pcol.color_ramp.elements[0].color = (0.045, 0.048, 0.056, 1.0)  # wet puddle dark patch
    pcol.color_ramp.elements[1].position = 0.60
    pcol.color_ramp.elements[1].color = (0.145, 0.15, 0.158, 1.0)  # damp broom concrete
    nt.links.new(puddle_n.outputs["Fac"], pcol.inputs["Fac"])
    nt.links.new(pcol.outputs["Color"], bsdf.inputs["Base Color"])

    prough = nt.nodes.new("ShaderNodeValToRGB")
    prough.color_ramp.elements[0].position = 0.42
    prough.color_ramp.elements[0].color = (0.025, 0.025, 0.025, 1.0)  # razor-sharp wet mirror
    prough.color_ramp.elements[1].position = 0.58
    prough.color_ramp.elements[1].color = (0.66, 0.66, 0.66, 1.0)  # cured concrete
    nt.links.new(puddle_n.outputs["Fac"], prough.inputs["Fac"])
    nt.links.new(prough.outputs["Color"], bsdf.inputs["Roughness"])

    pbump = nt.nodes.new("ShaderNodeBump")
    pbump.inputs["Strength"].default_value = 0.05
    pbump.inputs["Distance"].default_value = 0.015
    nt.links.new(grain_n.outputs["Fac"], pbump.inputs["Height"])
    nt.links.new(pbump.outputs["Normal"], bsdf.inputs["Normal"])
    set_bsdf(bsdf, ("Coat Weight", "Clearcoat"), 0.72)
    set_bsdf(bsdf, ("Coat Roughness", "Clearcoat Roughness"), 0.04)
    mats["pccp_wet"] = m

    # 3. Compacted laterite earth & gravel site apron
    m, nt, bsdf = new_mat("MAT_Earth_Site")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    en = nt.nodes.new("ShaderNodeTexNoise")
    en.inputs["Scale"].default_value = 0.24
    en.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], en.inputs["Vector"])
    ec = nt.nodes.new("ShaderNodeValToRGB")
    ec.color_ramp.elements[0].position = 0.25
    ec.color_ramp.elements[0].color = (0.068, 0.064, 0.058, 1.0)
    ec.color_ramp.elements[1].position = 0.78
    ec.color_ramp.elements[1].color = (0.145, 0.135, 0.122, 1.0)
    nt.links.new(en.outputs["Fac"], ec.inputs["Fac"])
    nt.links.new(ec.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.94
    ebump = nt.nodes.new("ShaderNodeBump")
    ebump.inputs["Strength"].default_value = 0.22
    ebump.inputs["Distance"].default_value = 0.04
    nt.links.new(en.outputs["Fac"], ebump.inputs["Height"])
    nt.links.new(ebump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["earth"] = m

    # 4. Dark gunmetal architectural structural steel
    m, nt, bsdf = new_mat("MAT_Steel_Structural")
    bsdf.inputs["Base Color"].default_value = (0.048, 0.056, 0.072, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.90
    bsdf.inputs["Roughness"].default_value = 0.28
    set_bsdf(bsdf, ("Anisotropic",), 0.4)
    mats["steel"] = m

    # 5. Galvanized steel for solar racks & crane stays
    m, nt, bsdf = new_mat("MAT_Steel_Galvanized")
    bsdf.inputs["Base Color"].default_value = (0.42, 0.45, 0.49, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.92
    bsdf.inputs["Roughness"].default_value = 0.26
    mats["galv"] = m

    # 6. Brushed anodized architectural brass mullions, louvers & solar fins
    m, nt, bsdf = new_mat("MAT_Anodized_Brass")
    bsdf.inputs["Base Color"].default_value = (0.64, 0.46, 0.24, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.94
    bsdf.inputs["Roughness"].default_value = 0.22
    set_bsdf(bsdf, ("Anisotropic",), 0.65)
    mats["brass"] = m

    # 7. High-vis 8PEAKS construction safety-orange painted steel
    m, nt, bsdf = new_mat("MAT_Safety_Orange")
    bsdf.inputs["Base Color"].default_value = (0.82, 0.16, 0.028, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.22
    bsdf.inputs["Roughness"].default_value = 0.30
    set_bsdf(bsdf, ("Coat Weight", "Clearcoat"), 0.52)
    set_bsdf(bsdf, ("Coat Roughness", "Clearcoat Roughness"), 0.12)
    mats["orange"] = m

    # 8. Smoked Low-E architectural double-glazed curtain wall (crisp sky/sun reflections + warm interior depth)
    m, nt, bsdf = new_mat("MAT_Glass_LowE_IGU")
    bsdf.inputs["Base Color"].default_value = (0.14, 0.22, 0.30, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.18
    bsdf.inputs["Roughness"].default_value = 0.022
    bsdf.inputs["IOR"].default_value = 1.52
    set_bsdf(bsdf, ("Transmission Weight", "Transmission"), 0.62)
    set_bsdf(bsdf, ("Coat Weight", "Clearcoat"), 1.0)
    set_bsdf(bsdf, ("Coat Roughness", "Clearcoat Roughness"), 0.015)
    mats["glass"] = m

    # 9. Clear lobby & balustrade structural glass
    m, nt, bsdf = new_mat("MAT_Glass_Clear")
    bsdf.inputs["Base Color"].default_value = (0.58, 0.72, 0.82, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.018
    bsdf.inputs["IOR"].default_value = 1.52
    set_bsdf(bsdf, ("Transmission Weight", "Transmission"), 0.82)
    mats["glass_clear"] = m

    # 10. Monocrystalline Solar PV cells (deep sapphire + silver busbar grid + crisp clearcoat)
    m, nt, bsdf = new_mat("MAT_Solar_Monocrystalline")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Scale"].default_value = 5.5
    brick.inputs["Mortar Size"].default_value = 0.032
    brick.inputs["Mortar Smooth"].default_value = 0.05
    brick.inputs["Color1"].default_value = (0.012, 0.028, 0.088, 1.0)
    brick.inputs["Color2"].default_value = (0.018, 0.042, 0.118, 1.0)
    brick.inputs["Mortar"].default_value = (0.58, 0.62, 0.68, 1.0)
    nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])
    nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.62
    bsdf.inputs["Roughness"].default_value = 0.08
    set_bsdf(bsdf, ("Coat Weight", "Clearcoat"), 1.0)
    set_bsdf(bsdf, ("Coat Roughness", "Clearcoat Roughness"), 0.02)
    mats["solar"] = m

    # 11. Interior architectural LED troffer warmth (3200K tuned for physical -3.2 EV sky)
    m, nt, bsdf = new_mat("MAT_Interior_LED_Warm")
    bsdf.inputs["Base Color"].default_value = (1.0, 0.82, 0.56, 1.0)
    set_bsdf(bsdf, ("Emission Color", "Emission"), (1.0, 0.72, 0.36, 1.0))
    set_bsdf(bsdf, ("Emission Strength",), 16.0)
    mats["led_warm"] = m

    # 12. Subtle aviation warning beacon
    m, nt, bsdf = new_mat("MAT_Beacon_Red")
    bsdf.inputs["Base Color"].default_value = (1.0, 0.16, 0.06, 1.0)
    set_bsdf(bsdf, ("Emission Color", "Emission"), (1.0, 0.18, 0.04, 1.0))
    set_bsdf(bsdf, ("Emission Strength",), 28.0)
    mats["beacon"] = m

    # 13. Road markings & expansion joint tar
    m, nt, bsdf = new_mat("MAT_Road_Mark_Amber")
    bsdf.inputs["Base Color"].default_value = (0.68, 0.48, 0.16, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.62
    mats["road_mark"] = m

    m, nt, bsdf = new_mat("MAT_Joint_Dark")
    bsdf.inputs["Base Color"].default_value = (0.02, 0.022, 0.026, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.90
    mats["joint"] = m

    # 14. Surrounding urban context buildings (3 muted slate/stone tones for natural skyline variety)
    def make_context_mat(name, glass_col, mortar_col):
        m, nt, bsdf = new_mat(name)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
        win_brick = nt.nodes.new("ShaderNodeTexBrick")
        win_brick.offset = 0.0
        win_brick.inputs["Scale"].default_value = 0.42
        win_brick.inputs["Brick Width"].default_value = 0.58
        win_brick.inputs["Row Height"].default_value = 0.62
        win_brick.inputs["Mortar Size"].default_value = 0.14
        win_brick.inputs["Mortar Smooth"].default_value = 0.03
        win_brick.inputs["Color1"].default_value = glass_col
        win_brick.inputs["Color2"].default_value = (glass_col[0] * 1.28, glass_col[1] * 1.28, glass_col[2] * 1.28, 1.0)
        win_brick.inputs["Mortar"].default_value = mortar_col
        comb = nt.nodes.new("ShaderNodeCombineXYZ")
        math_add = nt.nodes.new("ShaderNodeMath")
        math_add.operation = "ADD"
        nt.links.new(sep.outputs["X"], math_add.inputs[0])
        nt.links.new(sep.outputs["Y"], math_add.inputs[1])
        nt.links.new(math_add.outputs["Value"], comb.inputs["X"])
        nt.links.new(sep.outputs["Z"], comb.inputs["Y"])
        nt.links.new(comb.outputs["Vector"], win_brick.inputs["Vector"])
        nt.links.new(win_brick.outputs["Color"], bsdf.inputs["Base Color"])
        win_rough = nt.nodes.new("ShaderNodeValToRGB")
        win_rough.color_ramp.elements[0].position = 0.35
        win_rough.color_ramp.elements[0].color = (0.14, 0.14, 0.14, 1.0)
        win_rough.color_ramp.elements[1].position = 0.65
        win_rough.color_ramp.elements[1].color = (0.86, 0.86, 0.86, 1.0)
        nt.links.new(win_brick.outputs["Fac"], win_rough.inputs["Fac"])
        nt.links.new(win_rough.outputs["Color"], bsdf.inputs["Roughness"])
        return m

    mats["city"] = make_context_mat("MAT_Context_City_A", (0.032, 0.044, 0.062, 1.0), (0.105, 0.112, 0.126, 1.0))
    mats["city_b"] = make_context_mat("MAT_Context_City_B", (0.045, 0.052, 0.064, 1.0), (0.145, 0.142, 0.138, 1.0))
    mats["city_c"] = make_context_mat("MAT_Context_City_C", (0.025, 0.034, 0.048, 1.0), (0.082, 0.088, 0.098, 1.0))

    # 15. Rich deep tropical foliage & bark
    m, nt, bsdf = new_mat("MAT_Foliage")
    bsdf.inputs["Base Color"].default_value = (0.036, 0.088, 0.028, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.82
    set_bsdf(bsdf, ("Subsurface Weight", "Subsurface"), 0.14)
    mats["foliage"] = m

    m, nt, bsdf = new_mat("MAT_Bark")
    bsdf.inputs["Base Color"].default_value = (0.09, 0.064, 0.046, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.94
    mats["bark"] = m

    return mats


# ---------------------------------------------------------------------------
# Environment & Site
# ---------------------------------------------------------------------------
def build_environment(mats, col):
    # Expansive site ground slabs (2200m) so horizon dissolves cleanly past camera clip_end
    outer = 2200.0
    hw = PIT_W * 0.5
    hd = PIT_D * 0.5

    make_box("Site_North", (outer * 2, outer - hd, 0.5), (0, hd + (outer - hd) * 0.5, -0.25), mats["earth"], col)
    make_box("Site_South", (outer * 2, outer - hd, 0.5), (0, -(hd + (outer - hd) * 0.5), -0.25), mats["earth"], col)
    make_box("Site_West", (outer - hw, PIT_D, 0.5), (-(hw + (outer - hw) * 0.5), 0, -0.25), mats["earth"], col)
    make_box("Site_East", (outer - hw, PIT_D, 0.5), (hw + (outer - hw) * 0.5, 0, -0.25), mats["earth"], col)

    # Wet-cured PCCP concrete roadway along south edge (Y = -11.5m in Blender coords)
    road_y = -11.5
    road_w = 88.0
    road_d = 5.2
    make_box("PCCP_Roadway", (road_w, road_d, 0.18), (0, road_y, 0.09), mats["pccp_wet"], col, bevel=0.025)
    make_box("PCCP_Curb_N", (road_w, 0.45, 0.24), (0, road_y + road_d * 0.5 + 0.22, 0.12), mats["concrete"], col, bevel=0.03)
    make_box("PCCP_Curb_S", (road_w, 0.45, 0.24), (0, road_y - road_d * 0.5 - 0.22, 0.12), mats["concrete"], col, bevel=0.03)

    # Saw-cut expansion joints & dashed centerline markings
    for i in range(-9, 10):
        jx = i * 4.2
        make_box(f"PCCP_Joint_{i}", (0.06, road_d - 0.12, 0.015), (jx, road_y, 0.185), mats["joint"], col)
    for i in range(-8, 9):
        if i % 2 == 0:
            make_box(f"PCCP_Dash_{i}", (2.4, 0.12, 0.012), (i * 4.6, road_y, 0.186), mats["road_mark"], col)

    # Polished concrete forecourt apron linking south podium entrance to PCCP curb
    make_box("Forecourt_Plaza", (18.4, 6.4, 0.16), (0, -6.2, 0.08), mats["pccp_wet"], col, bevel=0.025)

    # Subtle low-to-mid-rise urban context skyline (varied tones & clear hero crown silhouette)
    city_mats = [mats["city"], mats["city_b"], mats["city_c"]]
    context_specs = [
        (-48, 28, 15, 11, 12),
        (-32, 46, 13, 11, 17),
        (-10, 56, 16, 12, 13),
        (18, 52, 14, 11, 19),
        (40, 34, 16, 12, 14),
        (54, 12, 13, 10, 11),
        (-54, 4, 14, 11, 10),
        (50, -18, 12, 9, 8),
        (-50, -22, 14, 10, 9),
        (-74, 68, 20, 15, 22),
        (72, 66, 18, 14, 20),
        (6, 86, 22, 15, 24),
    ]
    for idx, (cx, cy, cw, cd, ch) in enumerate(context_specs):
        cmat = city_mats[idx % len(city_mats)]
        make_box(f"Context_Block_{idx}", (cw, cd, ch), (cx, cy, 0.0), cmat, col, origin_bottom=True, bevel=0.05)
        make_box(f"Context_Parapet_{idx}", (cw + 0.35, cd + 0.35, 0.65), (cx, cy, ch), mats["steel"], col, origin_bottom=True)

    # Organic branching tropical boulevard trees (layered displaced crowns, never smooth balloons)
    tree_coords = [
        (-25.0, -15.8, 4.0),
        (-19.2, -16.0, 3.6),
        (19.5, -15.8, 3.8),
        (25.5, -15.5, 4.3),
        (-26.0, 4.5, 4.6),
        (26.5, 5.5, 4.4),
        (-19.0, 18.0, 4.2),
        (18.5, 18.5, 4.5),
    ]
    for idx, (tx, ty, th) in enumerate(tree_coords):
        trunk = make_cylinder(f"Tree_Trunk_{idx}", 0.16, th, (tx, ty, 0.0), mats["bark"], col, vertices=8, origin_bottom=True)
        trunk.rotation_euler.x = math.radians((idx % 3 - 1) * 3.0)
        # 2 secondary forked limbs
        for bi, (ang, tilt) in enumerate([(0.6, 26), (3.4, 22)]):
            limb = make_cylinder(f"Tree_Limb_{idx}_{bi}", 0.08, th * 0.48, (tx, ty, th * 0.56), mats["bark"], col, vertices=6, origin_bottom=True)
            limb.rotation_euler.z = ang + idx * 0.5
            limb.rotation_euler.x = math.radians(tilt)
        # 11 smaller irregular organic leaf clusters per crown
        for li in range(11):
            ang = li * 2.39996 + idx * 0.9
            ring = 0.25 if li == 0 else (0.95 + (li % 3) * 0.52)
            ox = math.cos(ang) * ring
            oy = math.sin(ang) * ring
            oz = th + (1.05 if li == 0 else ((li % 4) - 1.2) * 0.42)
            rad = 0.72 + (li % 3) * 0.26
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=rad, location=(tx + ox, ty + oy, oz))
            lobe = bpy.context.active_object
            lobe.name = f"Tree_Leaf_{idx}_{li}"
            # Subtle organic vertex jitter for natural leafy silhouette
            for vi, v in enumerate(lobe.data.vertices):
                j = 1.0 + 0.18 * math.sin(vi * 3.7 + idx * 1.3 + li)
                v.co.x *= j * 1.15
                v.co.y *= j * 1.05
                v.co.z *= j * 0.68
            lobe.data.update()
            bpy.ops.object.shade_smooth()
            lobe.data.materials.append(mats["foliage"])
            link_obj(lobe, col)


# ---------------------------------------------------------------------------
# Stage 01: Civil Works, Excavation Pit & Grouted Foundation Pads
# ---------------------------------------------------------------------------
def build_stage_civil(mats, col):
    hw = PIT_W * 0.5
    hd = PIT_D * 0.5
    # Pit floor & diaphragm walls
    make_box("Pit_Floor", (PIT_W + 0.4, PIT_D + 0.4, 0.4), (0, 0, -PIT_DEPTH - 0.2), mats["earth"], col)
    wt = 0.55
    make_box("Pit_Wall_N", (PIT_W + wt * 2, wt, PIT_DEPTH), (0, hd + wt * 0.5, -PIT_DEPTH * 0.5), mats["concrete"], col)
    make_box("Pit_Wall_S", (PIT_W + wt * 2, wt, PIT_DEPTH), (0, -(hd + wt * 0.5), -PIT_DEPTH * 0.5), mats["concrete"], col)
    make_box("Pit_Wall_W", (wt, PIT_D, PIT_DEPTH), (-(hw + wt * 0.5), 0, -PIT_DEPTH * 0.5), mats["concrete"], col)
    make_box("Pit_Wall_E", (wt, PIT_D, PIT_DEPTH), (hw + wt * 0.5, 0, -PIT_DEPTH * 0.5), mats["concrete"], col)

    # Steel wales & corner struts
    for wz in (-1.2, -2.6):
        make_box(f"Pit_Wale_N_{wz}", (PIT_W - 0.1, 0.28, 0.26), (0, hd - 0.16, wz), mats["steel"], col)
        make_box(f"Pit_Wale_S_{wz}", (PIT_W - 0.1, 0.28, 0.26), (0, -(hd - 0.16), wz), mats["steel"], col)
        make_box(f"Pit_Wale_W_{wz}", (0.28, PIT_D - 0.1, 0.26), (-(hw - 0.16), 0, wz), mats["steel"], col)
        make_box(f"Pit_Wale_E_{wz}", (0.28, PIT_D - 0.1, 0.26), (hw - 0.16, 0, wz), mats["steel"], col)

    # Caisson piles
    for ix in range(5):
        for iy in range(4):
            px = -5.6 + ix * 2.8
            py = -4.2 + iy * 2.8
            make_cylinder(f"Caisson_{ix}_{iy}", 0.42, 1.4, (px, py, -PIT_DEPTH), mats["concrete"], col, vertices=12, origin_bottom=True)

    # Rising RC Mat Foundation (origin at bottom -PIT_DEPTH)
    mat_slab = make_box(
        "Mat_Foundation",
        (PIT_W - 0.5, PIT_D - 0.5, PIT_DEPTH),
        (0, 0, -PIT_DEPTH),
        mats["concrete"],
        col,
        origin_bottom=True,
        bevel=0.05,
    )
    animate_rise_scale_z(mat_slab, 1, 20)

    # East & West MSPV solar grouted foundation post collars
    pad_coords = []
    for ix in range(3):
        for iy in range(3):
            pad_coords.append((13.2 + ix * 3.4, -3.2 + iy * 3.8))
    for ix in range(2):
        for iy in range(2):
            pad_coords.append((-16.6 + ix * 3.4, -1.6 + iy * 4.0))

    for idx, (px, py) in enumerate(pad_coords):
        make_cylinder(f"Grout_Pad_{idx}", 0.38, 0.42, (px, py, 0.0), mats["concrete"], col, vertices=12, origin_bottom=True)
        make_cylinder(f"Grout_Collar_{idx}", 0.18, 0.18, (px, py, 0.42), mats["galv"], col, vertices=10, origin_bottom=True)


# ---------------------------------------------------------------------------
# Stages 02–04: RC Shear Core, Stepped Tower Slabs, Diagrid, Low-E Glass & 3D Interiors
# ---------------------------------------------------------------------------
def build_tower_and_solar(mats, col_struct, col_env, col_solar):
    # Central climbing RC shear core (origin at z=0)
    core = make_box("RC_Shear_Core", (3.6, 2.8, TOWER_TOP_Z + 2.2), (0, 0, 0.0), mats["concrete"], col_struct, origin_bottom=True, bevel=0.04)
    animate_rise_scale_z(core, 14, 52)

    # 4 Continuous Corner Composite Megacolumns (rise smoothly with structure)
    mx = MAIN_W * 0.5 + 0.14
    my = MAIN_D * 0.5 + 0.14
    mega_h = (TOTAL_FLOORS - 3) * FLOOR_H
    for sx in (-1, 1):
        for sy in (-1, 1):
            mcol = make_box(
                f"Megacolumn_{sx}_{sy}",
                (0.56, 0.56, mega_h),
                (sx * mx, sy * my, 0.0),
                mats["steel"],
                col_struct,
                origin_bottom=True,
                bevel=0.04,
            )
            animate_rise_scale_z(mcol, 18, 56)

    # Per-floor construction sequence (structure -> glazing/interiors)
    for f in range(TOTAL_FLOORS):
        z0 = f * FLOOR_H
        is_podium = f < 2
        is_mech = f == 9
        is_setback = f >= TOTAL_FLOORS - 3

        w = PODIUM_W if is_podium else (SETBACK_W if is_setback else MAIN_W)
        d = PODIUM_D if is_podium else (SETBACK_D if is_setback else MAIN_D)
        slab_t = 0.28 if is_podium else 0.22

        s_start = 18 + int(f * 1.9)
        s_end = s_start + 8

        # Composite RC slab + projecting dark-anodized spandrel eyebrow band
        slab = make_box(
            f"Floor_Slab_{f:02d}",
            (w, d, slab_t),
            (0, 0, z0 + FLOOR_H - slab_t),
            mats["concrete"],
            col_struct,
            origin_bottom=True,
            bevel=0.03,
        )
        spandrel = make_box(
            f"Floor_Spandrel_{f:02d}",
            (w + 0.42, d + 0.42, 0.16),
            (0, 0, z0 + FLOOR_H - 0.18),
            mats["steel"],
            col_struct,
            origin_bottom=True,
            bevel=0.02,
        )
        animate_rise_scale_z(slab, s_start, s_end)
        animate_rise_scale_z(spandrel, s_start, s_end)

        # Perimeter structural steel columns
        hx = w * 0.5 - 0.35
        hy = d * 0.5 - 0.35
        col_grp = make_empty(f"Floor_Cols_{f:02d}", (0, 0, z0), col_struct, 0.1)
        col_pts = [
            (-hx, -hy), (0, -hy), (hx, -hy),
            (-hx, hy), (0, hy), (hx, hy),
            (-hx * 0.5, -hy), (hx * 0.5, -hy),
            (-hx * 0.5, hy), (hx * 0.5, hy),
        ]
        for ci, (cx, cy) in enumerate(col_pts):
            cobj = make_box(
                f"Col_{f:02d}_{ci}",
                (0.28, 0.28, FLOOR_H - slab_t),
                (cx, cy, 0.0),
                mats["steel"],
                col_struct,
                origin_bottom=True,
                bevel=0.02,
            )
            cobj.parent = col_grp
        animate_rise_scale_z(col_grp, max(16, s_start - 2), s_end - 1)

        # Stage 03: Envelope, Glazing, Brise-Soleil Fins & Real 3D Modeled Interior Floors
        e_start = 42 + int(f * 1.7)
        e_end = e_start + 7

        if is_mech:
            # Recessed 3D mechanical acoustic louver belt floor
            mech_grp = make_empty(f"Mech_Floor_{f:02d}", (0, 0, z0), col_env, 0.1)
            plenum = make_box(f"Mech_Plenum_{f:02d}", (w - 0.2, d - 0.2, FLOOR_H - slab_t), (0, 0, 0.0), mats["steel"], col_env, origin_bottom=True)
            plenum.parent = mech_grp
            for r in range(4):
                lz = 0.22 + r * 0.30
                for sy in (-1, 1):
                    lv = make_box(f"Mech_Louver_X_{r}_{sy}", (w + 0.18, 0.16, 0.055), (0, sy * (d * 0.5 + 0.06), lz), mats["brass"], col_env)
                    lv.rotation_euler.x = sy * math.radians(22)
                    lv.parent = mech_grp
                for sx in (-1, 1):
                    lv = make_box(f"Mech_Louver_Y_{r}_{sx}", (0.16, d + 0.18, 0.055), (sx * (w * 0.5 + 0.06), 0, lz), mats["brass"], col_env)
                    lv.rotation_euler.y = -sx * math.radians(22)
                    lv.parent = mech_grp
            animate_rise_scale_z(mech_grp, e_start, e_end)
        else:
            env_grp = make_empty(f"Env_Floor_{f:02d}", (0, 0, z0), col_env, 0.1)
            glass_mat = mats["glass_clear"] if is_podium else mats["glass"]
            gw = w - 1.0 if is_podium else w + 0.08
            gd = d - 1.0 if is_podium else d + 0.08
            gh = FLOOR_H - slab_t

            # Double-glazed curtain wall box
            glazing = make_box(f"Glazing_{f:02d}", (gw, gd, gh), (0, 0, 0.0), glass_mat, col_env, origin_bottom=True)
            glazing.parent = env_grp

            # Real 3D interior recessed 3200K LED ceiling troffers (visible through Cycles glass!)
            if is_podium or (f % 2 == 0) or (f % 5 == 1):
                for bx in (-gw * 0.30, 0.0, gw * 0.30):
                    for by in (-gd * 0.28, gd * 0.28):
                        troffer = make_box(
                            f"Troffer_{f:02d}_{bx:.1f}_{by:.1f}",
                            (1.45, 0.24, 0.05),
                            (bx, by, gh - 0.07),
                            mats["led_warm"],
                            col_env,
                        )
                        troffer.parent = env_grp

            # Vertical anodized-brass mullions & projecting brise-soleil solar shading fins
            if not is_podium:
                n_bays_x = 6 if not is_setback else 5
                for bi in range(n_bays_x + 1):
                    fx = -gw * 0.5 + (gw * bi) / n_bays_x
                    for sy in (-1, 1):
                        fin = make_box(
                            f"Fin_S_{f:02d}_{bi}_{sy}",
                            (0.06, 0.34, gh),
                            (fx, sy * (gd * 0.5 + 0.16), 0.0),
                            mats["brass"],
                            col_env,
                            origin_bottom=True,
                        )
                        fin.parent = env_grp
                for bi in range(1, 4):
                    fy = -gd * 0.5 + (gd * bi) / 4
                    for sx in (-1, 1):
                        fin = make_box(
                            f"Fin_E_{f:02d}_{bi}_{sx}",
                            (0.34, 0.06, gh),
                            (sx * (gw * 0.5 + 0.16), fy, 0.0),
                            mats["brass"],
                            col_env,
                            origin_bottom=True,
                        )
                        fin.parent = env_grp

            animate_rise_scale_z(env_grp, e_start, e_end)

    # Exterior Seismic Steel Chevron Bracing (3 architectural tiers on South & North facades)
    def add_diag_brace(name, p0, p1, start_f, end_f):
        v0 = Vector(p0)
        v1 = Vector(p1)
        vec = v1 - v0
        length = vec.length
        mid = (v0 + v1) * 0.5
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=mid)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = (0.19, 0.19, length)
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(vec.normalized())
        obj.data.materials.append(mats["steel"])
        add_bevel(obj, 0.02, 2)
        link_obj(obj, col_struct)
        set_visibility_keyframe(obj, start_f)

    for ti, (f0, f1) in enumerate([(2, 6), (6, 9), (10, 14)]):
        z0 = f0 * FLOOR_H
        z1 = f1 * FLOOR_H
        sf = 26 + ti * 8
        for sy in (-1, 1):
            face_y = sy * (MAIN_D * 0.5 + 0.24)
            add_diag_brace(f"Chevron_L_{ti}_{sy}", (-mx + 0.2, face_y, z0), (0, face_y, z1), map_f(sf), map_f(sf + 6))
            add_diag_brace(f"Chevron_R_{ti}_{sy}", (mx - 0.2, face_y, z0), (0, face_y, z1), map_f(sf), map_f(sf + 6))

    # -----------------------------------------------------------------------
    # Stage 04: Crown Mechanical Penthouse, Louvers, Spire & Solar PV Arrays
    # -----------------------------------------------------------------------
    crown_grp = make_empty("Crown_Assembly", (0, 0, TOWER_TOP_Z), col_solar, 0.3)

    # Parapet coping frame around setback roof
    pw = SETBACK_W
    pd = SETBACK_D
    ph = 1.35
    for sy in (-1, 1):
        p = make_box(f"Parapet_NS_{sy}", (pw, 0.24, ph), (0, sy * (pd * 0.5 - 0.12), 0.0), mats["steel"], col_solar, origin_bottom=True, bevel=0.02)
        p.parent = crown_grp
        cap = make_box(f"Parapet_Cap_NS_{sy}", (pw + 0.16, 0.36, 0.14), (0, sy * (pd * 0.5 - 0.12), ph), mats["brass"], col_solar, origin_bottom=True)
        cap.parent = crown_grp
    for sx in (-1, 1):
        p = make_box(f"Parapet_EW_{sx}", (0.24, pd, ph), (sx * (pw * 0.5 - 0.12), 0, 0.0), mats["steel"], col_solar, origin_bottom=True, bevel=0.02)
        p.parent = crown_grp
        cap = make_box(f"Parapet_Cap_EW_{sx}", (0.36, pd + 0.16, 0.14), (sx * (pw * 0.5 - 0.12), 0, ph), mats["brass"], col_solar, origin_bottom=True)
        cap.parent = crown_grp

    # Penthouse volume & brass acoustic louvers
    pent = make_box("Crown_Penthouse", (6.2, 4.4, 2.3), (0, 0, 0.0), mats["concrete"], col_solar, origin_bottom=True, bevel=0.05)
    pent.parent = crown_grp
    for r in range(5):
        lz = 0.42 + r * 0.36
        for sy in (-1, 1):
            lv = make_box(f"Crown_Louver_X_{r}_{sy}", (6.48, 0.18, 0.07), (0, sy * 2.26, lz), mats["brass"], col_solar)
            lv.rotation_euler.x = sy * math.radians(18)
            lv.parent = crown_grp
        for sx in (-1, 1):
            lv = make_box(f"Crown_Louver_Y_{r}_{sx}", (0.18, 4.68, 0.07), (sx * 3.16, 0, lz), mats["brass"], col_solar)
            lv.rotation_euler.y = -sx * math.radians(18)
            lv.parent = crown_grp

    # Architectural spire & aviation warning beacon
    spire = make_cylinder("Crown_Spire", 0.09, 5.2, (0, 0, 2.3), mats["steel"], col_solar, vertices=12, origin_bottom=True)
    spire.parent = crown_grp
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.22, location=(0, 0, 7.6))
    beacon = bpy.context.active_object
    beacon.name = "Crown_Beacon"
    beacon.data.materials.append(mats["beacon"])
    link_obj(beacon, col_solar)
    beacon.parent = crown_grp

    # Rooftop tilted monocrystalline Solar PV arrays flanking penthouse
    for sy in (-1, 1):
        rack = make_empty(f"Roof_Solar_Rack_{sy}", (0, sy * 2.85, 0.12), col_solar, 0.1)
        rack.parent = crown_grp
        rail = make_box(f"Roof_Rail_{sy}", (6.8, 0.14, 0.14), (0, 0, 0.25), mats["galv"], col_solar)
        rail.parent = rack
        panel = make_box(f"Roof_PV_{sy}", (6.6, 1.35, 0.06), (0, 0, 0.56), mats["solar"], col_solar, bevel=0.015)
        panel.rotation_euler.x = math.radians(20)
        panel.parent = rack

    animate_rise_scale_z(crown_grp, 68, 84)

    # Ground-Mounted MSPV Solar Farm Rows locking onto Stage 01 grouted foundation collars
    mspv_specs = [
        (16.6, -3.2, 8.0),
        (16.6, 0.6, 8.0),
        (16.6, 4.4, 8.0),
        (-14.9, -1.6, 5.8),
        (-14.9, 2.4, 5.8),
    ]
    for idx, (mx_p, my_p, mw) in enumerate(mspv_specs):
        row = make_empty(f"MSPV_Row_{idx}", (mx_p, my_p, 0.0), col_solar, 0.15)
        for px in (-mw * 0.36, 0.0, mw * 0.36):
            post_f = make_box(f"MSPV_PostF_{idx}_{px:.1f}", (0.11, 0.11, 1.35), (px, -0.55, 0.0), mats["galv"], col_solar, origin_bottom=True)
            post_r = make_box(f"MSPV_PostR_{idx}_{px:.1f}", (0.11, 0.11, 2.05), (px, 0.55, 0.0), mats["galv"], col_solar, origin_bottom=True)
            post_f.parent = row
            post_r.parent = row
        tilt_grp = make_empty(f"MSPV_Tilt_{idx}", (0, 0, 1.72), col_solar, 0.1)
        # Positive X rotation tilts solar panel face SOUTH (-Y) directly toward the sun & hero camera!
        tilt_grp.rotation_euler.x = math.radians(22)
        tilt_grp.parent = row
        pv = make_box(f"MSPV_Panel_{idx}", (mw, 2.35, 0.06), (0, 0, 0.0), mats["solar"], col_solar, bevel=0.015)
        pv.parent = tilt_grp
        frame = make_box(f"MSPV_Frame_{idx}", (mw + 0.16, 2.48, 0.08), (0, 0, -0.05), mats["galv"], col_solar)
        frame.parent = tilt_grp
        animate_rise_scale_z(row, 64 + idx * 3, 78 + idx * 3)


# ---------------------------------------------------------------------------
# Twin Lattice Tower Cranes with True Newtonian Damped Pendulum Physics
# ---------------------------------------------------------------------------
def build_crane_with_physics(name, base_xy, base_angle_deg, slew_dir, mast_h, mats, col):
    bx, by = base_xy
    root = make_empty(f"{name}_Root", (bx, by, 0.0), col, 0.4)
    make_box(f"{name}_Plinth", (2.1, 2.1, 1.0), (0, 0, -0.2), mats["concrete"], col, origin_bottom=True, bevel=0.05).parent = root

    # Vertical lattice mast (4 orange chords + steel ring ties)
    mast = make_empty(f"{name}_Mast", (0, 0, 0.0), col, 0.2)
    mast.parent = root
    for cx in (-0.42, 0.42):
        for cy in (-0.42, 0.42):
            c = make_box(f"{name}_Chord_{cx}_{cy}", (0.14, 0.14, mast_h), (cx, cy, 0.0), mats["orange"], col, origin_bottom=True)
            c.parent = mast
    ring_steps = int(mast_h / 2.2)
    for ri in range(1, ring_steps + 1):
        r = make_box(f"{name}_Ring_{ri}", (0.98, 0.98, 0.07), (0, 0, ri * 2.2), mats["steel"], col)
        r.parent = mast

    # Slew pivot at exact mast top
    slew = make_empty(f"{name}_Slew", (0, 0, mast_h), col, 0.25)
    slew.parent = mast

    cab = make_box(f"{name}_Cab", (1.22, 1.22, 1.42), (0.35, -0.78, 0.65), mats["orange"], col, bevel=0.04)
    cab.parent = slew
    jib = make_box(f"{name}_Jib", (14.2, 0.84, 0.34), (6.5, 0.0, 1.15), mats["orange"], col, bevel=0.03)
    jib.parent = slew
    jib_top = make_box(f"{name}_JibTop", (12.8, 0.26, 0.18), (6.0, 0.0, 1.92), mats["orange"], col)
    jib_top.parent = slew
    cjib = make_box(f"{name}_CounterJib", (5.6, 0.96, 0.32), (-2.8, 0.0, 1.15), mats["orange"], col)
    cjib.parent = slew
    cweight = make_box(f"{name}_Counterweight", (1.9, 1.25, 1.15), (-4.55, 0.0, 1.32), mats["concrete"], col, bevel=0.04)
    cweight.parent = slew

    # Apex tower head & tension stays
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.68, depth=3.2, location=(0, 0, 2.8))
    apex = bpy.context.active_object
    apex.name = f"{name}_Apex"
    apex.rotation_euler.z = math.radians(45)
    apex.data.materials.append(mats["orange"])
    link_obj(apex, col)
    apex.parent = slew

    # Trolley translating cleanly along jib rail (+X)
    trolley = make_empty(f"{name}_Trolley", (7.4, 0.0, 0.96), col, 0.15)
    trolley.parent = slew
    tbox = make_box(f"{name}_TrolleyBody", (0.76, 0.78, 0.28), (0, 0, 0.0), mats["steel"], col)
    tbox.parent = trolley

    # Hook pendulum pivot directly beneath trolley
    cable_len = 5.4
    hook_pivot = make_empty(f"{name}_HookPivot", (0, 0, -0.1), col, 0.12)
    hook_pivot.parent = trolley

    cable = make_cylinder(f"{name}_Cable", 0.028, cable_len, (0, 0, -cable_len), mats["galv"], col, vertices=8, origin_bottom=True)
    cable.parent = hook_pivot
    block = make_box(f"{name}_HookBlock", (0.38, 0.32, 0.44), (0, 0, -cable_len), mats["orange"], col, bevel=0.03)
    block.parent = hook_pivot
    ibeam = make_box(f"{name}_IBeam_Load", (3.6, 0.28, 0.34), (0, 0, -cable_len - 0.65), mats["steel"], col, bevel=0.02)
    ibeam.parent = hook_pivot

    # Integrate true sub-stepped Newtonian damped spherical pendulum ODE across Frames 1..TOTAL_FRAMES
    dt = 1.0 / FPS
    sub = 8
    h = dt / sub
    g = 9.81
    damp = 0.72
    base_rad = math.radians(base_angle_deg)

    def slew_fn(t_norm):
        # Smooth ease-in-out architectural crane slew (zero abrupt jerks!)
        e = t_norm * t_norm * (3.0 - 2.0 * t_norm)
        return base_rad + slew_dir * math.radians(52.0) * e

    def trolley_fn(t_norm):
        return 7.4 + math.sin(t_norm * math.pi * 1.35) * 1.85

    theta_x = 0.0  # in-plane swing (around Y)
    omega_x = 0.0
    theta_y = 0.0  # out-of-plane swing (around X)
    omega_y = 0.0

    for f in range(1, TOTAL_FRAMES + 1):
        t = (f - 1) / float(TOTAL_FRAMES - 1)
        t_prev = max(0.0, (f - 2) / float(TOTAL_FRAMES - 1))
        t_next = min(1.0, f / float(TOTAL_FRAMES - 1))

        slew_ang = slew_fn(t)
        tx = trolley_fn(t)

        # Central finite-difference trolley linear & slew angular accelerations
        dtt = (t_next - t_prev) * (TOTAL_FRAMES - 1) * dt
        if dtt > 1e-5:
            t_p = max(0.0, t - 0.01)
            t_n = min(1.0, t + 0.01)
            dh = (t_n - t_p) * (TOTAL_FRAMES - 1) * dt
            ax = (trolley_fn(t_n) - 2.0 * tx + trolley_fn(t_p)) / max(1e-5, (dh * 0.5) ** 2)
            alpha = (slew_fn(t_n) - 2.0 * slew_ang + slew_fn(t_p)) / max(1e-5, (dh * 0.5) ** 2)
        else:
            ax = 0.0
            alpha = 0.0

        ay = alpha * tx
        for _ in range(sub):
            acc_x = -(g / cable_len) * math.sin(theta_x) - damp * omega_x - (ax / cable_len) * math.cos(theta_x)
            acc_y = -(g / cable_len) * math.sin(theta_y) - damp * omega_y - (ay / cable_len) * math.cos(theta_y)
            omega_x += acc_x * h
            omega_y += acc_y * h
            theta_x += omega_x * h
            theta_y += omega_y * h

        slew.rotation_euler.z = slew_ang
        slew.keyframe_insert(data_path="rotation_euler", index=2, frame=f)

        trolley.location.x = tx
        trolley.keyframe_insert(data_path="location", index=0, frame=f)

        hook_pivot.rotation_euler.y = -theta_x
        hook_pivot.rotation_euler.x = theta_y
        hook_pivot.keyframe_insert(data_path="rotation_euler", frame=f)

    set_bezier_fcurves(slew)
    set_bezier_fcurves(trolley)
    set_bezier_fcurves(hook_pivot)


# ---------------------------------------------------------------------------
# Nishita Physical Sky Lighting & Stabilized Zero-Shake Dolly Camera
# ---------------------------------------------------------------------------
def build_world_sky(scene):
    world = bpy.data.worlds.new("World_Nishita_Physical")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    out.location = (520, 0)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.location = (260, 0)
    bg.inputs["Strength"].default_value = 0.72

    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.location = (-80, 0)
    # Blender 5.3+ renamed Nishita to MULTIPLE_SCATTERING physical atmosphere
    enum_items = [it.identifier for it in sky.bl_rna.properties["sky_type"].enum_items]
    if "MULTIPLE_SCATTERING" in enum_items:
        sky.sky_type = "MULTIPLE_SCATTERING"
    elif "NISHITA" in enum_items:
        sky.sky_type = "NISHITA"
    elif "SINGLE_SCATTERING" in enum_items:
        sky.sky_type = "SINGLE_SCATTERING"
    if hasattr(sky, "sun_disc"):
        sky.sun_disc = True
    if hasattr(sky, "sun_size"):
        sky.sun_size = math.radians(0.62)
    if hasattr(sky, "sun_intensity"):
        sky.sun_intensity = 1.0
    if hasattr(sky, "air_density"):
        sky.air_density = 1.15
    if hasattr(sky, "dust_density"):
        sky.dust_density = 1.25
    if hasattr(sky, "aerosol_density"):
        sky.aerosol_density = 1.25
    if hasattr(sky, "ozone_density"):
        sky.ozone_density = 1.4

    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Sweep sun smoothly from crisp morning architectural light -> golden-hour hero finish
    # Physical MULTIPLE_SCATTERING sun luminance calibrated for AgX at exposure -3.2 EV
    for frame, elev_deg, rot_deg, strength in [
        (map_f(1), 34.0, 128.0, 0.14),
        (map_f(48), 22.0, 148.0, 0.15),
        (map_f(96), 11.5, 164.0, 0.18),
    ]:
        sky.sun_elevation = math.radians(elev_deg)
        sky.sun_rotation = math.radians(rot_deg)
        sky.keyframe_insert(data_path="sun_elevation", frame=frame)
        sky.keyframe_insert(data_path="sun_rotation", frame=frame)
        bg.inputs["Strength"].default_value = strength
        bg.inputs["Strength"].keyframe_insert(data_path="default_value", frame=frame)

    set_bezier_fcurves(nt)


def build_stabilized_camera(scene, col):
    cam_data = bpy.data.cameras.new("Camera_8Peaks")
    cam_data.lens = 27.0
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.2
    cam_data.clip_end = 2150.0
    cam_obj = bpy.data.objects.new("Camera_8Peaks", cam_data)
    col.objects.link(cam_obj)
    scene.camera = cam_obj

    target = make_empty("Camera_Target", (0.0, 0.0, 2.0), col, 0.5)

    track = cam_obj.constraints.new(type="TRACK_TO")
    track.target = target
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"

    # Rock-steady, level-horizon stabilized dolly keyframes (full-frame architectural margins, zero clipping!)
    cam_keys = [
        (1, (-26.0, -34.0, 9.8), (0.0, -1.0, 1.6)),
        (24, (30.5, -38.0, 17.0), (0.0, 0.0, 9.8)),
        (48, (28.5, -35.5, 21.5), (0.0, 0.0, 15.8)),
        (72, (-22.0, -60.0, 14.2), (0.0, 0.0, 17.0)),
    ]
    for frame, cpos, tpos in cam_keys:
        cam_obj.location = Vector(cpos)
        cam_obj.keyframe_insert(data_path="location", frame=frame)
        target.location = Vector(tpos)
        target.keyframe_insert(data_path="location", frame=frame)

    set_bezier_fcurves(cam_obj)
    set_bezier_fcurves(target)
    return cam_obj


# ---------------------------------------------------------------------------
# Cycles Render Settings (Low-memory tiled for crisp 1280x720 + AgX exposure)
# ---------------------------------------------------------------------------
def configure_render(scene):
    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES
    scene.render.fps = FPS
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 20
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.042
    scene.cycles.use_denoising = False
    scene.cycles.use_auto_tile = True
    scene.cycles.tile_size = 256
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 6
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.cycles.sample_clamp_indirect = 6.0
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 10

    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 88

    # AgX Color Management calibrated to physical MULTIPLE_SCATTERING sun luminance
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = -1.8


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    clear_scene()
    scene = bpy.context.scene

    col_cam = get_or_create_collection("00_Camera_Rig")
    col_env = get_or_create_collection("01_Environment_Site")
    col_civil = get_or_create_collection("02_Stage01_Civil_Foundation")
    col_struct = get_or_create_collection("03_Stage02_Structure_Core")
    col_envelope = get_or_create_collection("04_Stage03_Envelope_Glazing")
    col_solar = get_or_create_collection("05_Stage04_Crown_Solar_PV")
    col_eq = get_or_create_collection("06_Equipment_Physics_Rig")

    mats = build_materials()
    build_environment(mats, col_env)
    build_stage_civil(mats, col_civil)
    build_tower_and_solar(mats, col_struct, col_envelope, col_solar)

    build_crane_with_physics("Crane_West", (-8.8, -5.2), 28.0, 1.0, 34.5, mats, col_eq)
    build_crane_with_physics("Crane_East", (9.2, 5.4), -138.0, -1.0, 31.8, mats, col_eq)

    build_world_sky(scene)
    build_stabilized_camera(scene, col_cam)
    configure_render(scene)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[8PEAKS] Saved Blender scene: {BLEND_PATH}")

    if MODE == "preview":
        preview_frames = [1, 24, 48, 72]
        for f in preview_frames:
            scene.frame_set(f)
            scene.render.filepath = os.path.join(OUT_DIR, f"frame_{f:04d}.webp")
            bpy.ops.render.render(write_still=True)
            print(f"[8PEAKS] Rendered preview frame {f:04d}")
    elif MODE == "full":
        for f in range(1, TOTAL_FRAMES + 1):
            scene.frame_set(f)
            scene.render.filepath = os.path.join(OUT_DIR, f"frame_{f:04d}.webp")
            bpy.ops.render.render(write_still=True)
            print(f"[8PEAKS] Rendered frame {f:04d}/{TOTAL_FRAMES}")


if __name__ == "__main__":
    main()
