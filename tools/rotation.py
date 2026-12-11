"""Right-angle part transforms, matching rotation.js."""
VALID_ROTATIONS=(0,90,180,270)

def size(part,definition):
    w,h=definition["size"]["w"],definition["size"]["h"]
    return (w,h) if part.get("rotation",0)%180==0 else (h,w)

def point(part,pin,definition):
    w,h=definition["size"]["w"],definition["size"]["h"]
    x,y=pin["x"],pin["y"]
    rotation=part.get("rotation",0)
    if rotation==90:
        x,y=h-y,x
    elif rotation==180:
        x,y=w-x,h-y
    elif rotation==270:
        x,y=y,w-x
    return part["x"]+x,part["y"]+y

def svg_transform(part,definition):
    x,y=part["x"],part["y"]
    w,h=definition["size"]["w"],definition["size"]["h"]
    rotation=part.get("rotation",0)
    if rotation==90:
        return f"translate({x} {y}) translate({h} 0) rotate(90)"
    if rotation==180:
        return f"translate({x} {y}) translate({w} {h}) rotate(180)"
    if rotation==270:
        return f"translate({x} {y}) translate(0 {w}) rotate(270)"
    return f"translate({x} {y})"
