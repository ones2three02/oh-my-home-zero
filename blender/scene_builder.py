import bpy


HOUSE_ROOT_NAME = "HouseRoot"
CHILD_COLLECTION_NAMES = (
    "Architecture",
    "Rooms",
    "Walls",
    "Doors",
    "Windows",
    "Furniture",
    "Lights",
)


def ensure_collections():
    scene_root = bpy.context.scene.collection
    house_root = bpy.data.collections.get(HOUSE_ROOT_NAME)
    if house_root is None:
        house_root = bpy.data.collections.new(HOUSE_ROOT_NAME)
    if scene_root.children.get(HOUSE_ROOT_NAME) is None:
        scene_root.children.link(house_root)

    collections = {HOUSE_ROOT_NAME: house_root}
    for name in CHILD_COLLECTION_NAMES:
        collection = bpy.data.collections.get(name)
        if collection is None:
            collection = bpy.data.collections.new(name)
        if house_root.children.get(name) is None:
            house_root.children.link(collection)
        collections[name] = collection

    return collections


def reset_scene():
    for scene_object in list(bpy.data.objects):
        bpy.data.objects.remove(scene_object, do_unlink=True)
    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection)

    return ensure_collections()


def create_entity_object(entity_type, entity, collection_name):
    collections = ensure_collections()
    collection = collections[collection_name]
    entity_id = entity["id"]

    entity_object = bpy.data.objects.new(f"{entity_type}__{entity_id}", None)
    collection.objects.link(entity_object)
    entity_object["entityId"] = entity_id
    entity_object["entityType"] = entity_type

    for property_name in ("roomId", "displayName"):
        if property_name in entity and entity[property_name] is not None:
            entity_object[property_name] = entity[property_name]

    return entity_object
