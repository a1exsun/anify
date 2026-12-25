"""Append the authored collections in source metres, before room batching."""
import bpy

from palette import MATERIALS, MODEL_DIR


def append_group(asset, group, include=None):
    path = MODEL_DIR / asset / (asset + ".blend")
    with bpy.data.libraries.load(str(path), link=False) as (source, target):
        assert group in source.collections, (path, group)
        target.collections = [group]
    collection, = target.collections
    bpy.context.scene.collection.children.link(collection)
    bpy.context.view_layer.update()
    if include:
        for ob in list(collection.all_objects):
            if ob.type == "MESH" and not include(ob.name.partition(".")[0]):
                bpy.data.objects.remove(ob, do_unlink=True)
    count = 0
    for ob in collection.all_objects:
        if ob.type != "MESH":
            continue
        assert ob.matrix_world.determinant() > 0 and len(ob.data.uv_layers) == 1, ob.name
        assert ob.data.materials and all(slot for slot in ob.data.materials), ob.name
        for index, material in enumerate(ob.data.materials):
            # Appending a second collection can rename a shared material .001.
            name = material.name.partition(".")[0]
            # Honed stone shares the same atlas and tint as glazed ceramic.
            if (asset, ob.name) in (("Spring", "SpringTop"), ("Lagoon", "BathShelf")):
                assert name == "MI_S9CeladonGlaze"
                name = "MI_S9Celadon"
            assert name in MATERIALS or name in (
                "M_SolaceDisplay", "M_SolaceMirror", "M_SolacePearl", "M_SolaceOven",
            ), (path, name)
            ob.data.materials[index] = bpy.data.materials[name]
        ob["keep_uv"] = True
        if asset == "Inlay":
            # Carry membership through the room join without adding a material slot.
            mark = ob.data.attributes.get("inlay") or ob.data.attributes.new("inlay", 'INT', 'FACE')
            mark.data.foreach_set("value", [1] * len(ob.data.polygons))
        count += len(ob.data.loop_triangles)
    assert count, group
    print(f"[solace] {path.stem}/{group}: {count} source triangles", flush=True)
