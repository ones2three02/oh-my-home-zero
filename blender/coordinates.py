def to_blender_position(position):
    x, y, z = position
    return (x, -z, y)


def from_blender_position(position):
    x, y, z = position
    return (x, z, -y)
