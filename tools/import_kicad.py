#!/usr/bin/env python3
"""Convert a pinned KiCad .kicad_mod footprint into a Circuit Atlas registry entry.

This creates a PCB *footprint view*, not a breadboard or populated-device drawing.
The resulting registry entry is derived from the source footprint and retains its
license. No network, KiCad installation, or third-party Python packages required.
"""
import argparse
import json
import math
import pathlib
import re
import sys

TOKEN = re.compile(r'\s*("(?:\\.|[^"\\])*"|[()]|[^\s()"]+)')
MM_TO_UNITS = 14.0
MARGIN = 16.0


def parse_sexpr(source):
    """Parse nested KiCad s-expressions, including quoted strings."""
    roots, stack = [], []
    index = 0
    while index < len(source):
        if source[index:].strip() == "":
            break
        m = TOKEN.match(source, index)
        if m is None:
            raise ValueError("Invalid KiCad syntax near offset " + str(index))
        index = m.end()
        token = m.group(1)
        if token == "(":
            entry = []
            if stack:
                stack[-1].append(entry)
            else:
                roots.append(entry)
            stack.append(entry)
        elif token == ")":
            if not stack:
                raise ValueError("Unexpected closing parenthesis")
            stack.pop()
        else:
            value = json.loads(token) if token.startswith('"') else token
            if not stack:
                raise ValueError("Data outside s-expression")
            stack[-1].append(value)
    if stack or len(roots) != 1:
        raise ValueError("Expected exactly one complete footprint")
    if not roots[0] or roots[0][0] not in ("module", "footprint"):
        raise ValueError("Not a KiCad footprint")
    return roots[0]


def children(expr, keyword):
    return [item for item in expr[1:]
            if isinstance(item, list) and item and item[0] == keyword]


def child(expr, keyword):
    return next(iter(children(expr, keyword)), None)


def floats(expr, count=2):
    if expr is None or len(expr) < count+1:
        raise ValueError("Missing KiCad coordinate or size")
    values = [float(x) for x in expr[1:count+1]]
    if not all(math.isfinite(x) for x in values):
        raise ValueError("Non-finite footprint geometry")
    return values


def rect_shape(x, y, width, height, rx=0, **extra):
    return {"tag":"rect","attrs":{"x":round(x,3),"y":round(y,3),
            "width":round(width,3),"height":round(height,3),
            "rx":round(rx,3),**extra}}


def convert(source, name, component_id, source_url, revision,
            license_id="CC-BY-SA-4.0", attribution="KiCad Library Contributors",
            board_footprint=False):
    """Return a Circuit Atlas component definition with source provenance."""
    root = parse_sexpr(source)
    primitives = []
    pads = []
    bounds = []

    def point(x, y):
        if not all(math.isfinite(n) for n in (x,y)):
            raise ValueError("Non-finite coordinate")
        bounds.append((x,y))

    for item in root[1:]:
        if not isinstance(item,list) or not item:
            continue
        kind = item[0]
        layer = child(item,"layer")
        if kind in ("fp_line","fp_rect","fp_circle","fp_arc","fp_poly"):
            if layer and len(layer)>1 and layer[1] not in ("F.SilkS","F.Fab"):
                continue
            outline = "#263945" if not layer or layer[1]=="F.SilkS" else "#70818a"
            if kind == "fp_line":
                a,b = floats(child(item,"start")), floats(child(item,"end"))
                point(*a);point(*b)
                primitives.append(("line",a,b,outline))
            elif kind == "fp_rect":
                a,b=floats(child(item,"start")),floats(child(item,"end"))
                point(*a);point(*b)
                primitives.append(("rect",a,b,outline))
            elif kind == "fp_circle":
                center,end=floats(child(item,"center")),floats(child(item,"end"))
                radius=math.dist(center,end)
                point(center[0]-radius,center[1]-radius)
                point(center[0]+radius,center[1]+radius)
                primitives.append(("circle",center,radius,outline))
            elif kind == "fp_arc":
                # KiCad 5: start is centre, end is arc start, angle is sweep.
                center,start=floats(child(item,"start")),floats(child(item,"end"))
                angle_node=child(item,"angle")
                if angle_node is None:continue
                sweep=float(angle_node[1])
                radius=math.dist(center,start)
                theta=math.radians(sweep)
                dx,dy=start[0]-center[0],start[1]-center[1]
                endpoint=(center[0]+dx*math.cos(theta)-dy*math.sin(theta),
                          center[1]+dx*math.sin(theta)+dy*math.cos(theta))
                point(center[0]-radius,center[1]-radius)
                point(center[0]+radius,center[1]+radius)
                primitives.append(("arc",start,endpoint,radius,sweep,outline))
            # Other shapes are intentionally omitted pending dedicated support.
        elif kind=="pad":
            if len(item)<4:continue
            number=str(item[1]); pad_type=str(item[2]); pad_shape=str(item[3])
            at=floats(child(item,"at")); width,height=floats(child(item,"size"))
            if width<=0 or height<=0:raise ValueError("Nonpositive pad size")
            if pad_shape not in ("rect","oval","circle","roundrect"):
                raise ValueError("Unsupported pad shape: "+pad_shape)
            if len(pads)>4096:raise ValueError("Footprint contains too many pads")
            point(at[0]-width/2,at[1]-height/2)
            point(at[0]+width/2,at[1]+height/2)
            drill_node=child(item,"drill")
            drill=float(drill_node[1]) if drill_node and len(drill_node)>1 else 0
            roundness=child(item,"roundrect_rratio")
            ratio=float(roundness[1]) if roundness else 0.23
            if pad_shape=="roundrect" and not 0<=ratio<=0.5:
                raise ValueError("Invalid pad corner ratio")
            pads.append((number,at,width,height,pad_type,pad_shape,drill,ratio))
    if not pads:
        raise ValueError("Footprint has no pads")
    if not bounds:
        raise ValueError("Footprint has no geometry")
    minx=min(p[0] for p in bounds); miny=min(p[1] for p in bounds)
    maxx=max(p[0] for p in bounds); maxy=max(p[1] for p in bounds)
    def xx(x): return round(MARGIN+(x-minx)*MM_TO_UNITS,3)
    def yy(y): return round(MARGIN+(y-miny)*MM_TO_UNITS,3)

    art = []
    size = {"w":round((maxx-minx)*MM_TO_UNITS+2*MARGIN,3),
            "h":round((maxy-miny)*MM_TO_UNITS+2*MARGIN,3)}
    art.append(rect_shape(1,1,size["w"]-2,size["h"]-2,8,
                          **{"fill":"#f1f5f4","stroke":"#c4d3d4","stroke-width":1}))
    # Silkscreen geometry is derived from the footprint; no invented body outline.
    for primitive in primitives:
        kind=primitive[0]
        if kind=="line":
            _,a,b,color=primitive
            art.append({"tag":"line","attrs":{"x1":xx(a[0]),"y1":yy(a[1]),
                     "x2":xx(b[0]),"y2":yy(b[1]),
                     "stroke":color,"stroke-width":1.9,"stroke-linecap":"round"}})
        elif kind=="rect":
            _,a,b,color=primitive
            art.append(rect_shape(xx(min(a[0],b[0])),yy(min(a[1],b[1])),
                      abs(b[0]-a[0])*MM_TO_UNITS,abs(b[1]-a[1])*MM_TO_UNITS,
                      **{"fill":"none","stroke":color,"stroke-width":1.9}))
        elif kind=="circle":
            _,center,radius,color=primitive
            art.append({"tag":"circle","attrs":{"cx":xx(center[0]),"cy":yy(center[1]),
                 "r":round(radius*MM_TO_UNITS,3),"fill":"none",
                 "stroke":color,"stroke-width":1.9}})
        elif kind=="arc":
            _,start,end,radius,sweep,color=primitive
            if radius>0 and abs(sweep)>0:
                large=1 if abs(sweep)>180 else 0
                flag=1 if sweep>0 else 0
                d=f"M {xx(start[0])} {yy(start[1])} A {radius*MM_TO_UNITS:.3f} {radius*MM_TO_UNITS:.3f} 0 {large} {flag} {xx(end[0])} {yy(end[1])}"
                art.append({"tag":"path","attrs":{"d":d,"fill":"none",
                            "stroke":color,"stroke-width":1.9}})
    pins=[]
    used=set()
    # Small two-terminal surface-mount packages and single-row lead frames
    # cannot accommodate numeric labels beside their pads. Pin identities
    # remain available through the interactive pin hit targets and inspector.
    y_rows=sorted({pad[1][1] for pad in pads})
    show_side_labels=(y_rows[-1]-y_rows[0])>2.8
    fine_pitch=(len(y_rows)>1 and min(b-a for a,b in zip(y_rows,y_rows[1:]))<1.8)
    for number,at,width,height,pad_type,pad_shape,drill,ratio in pads:
        if number in used:
            # Repeated pad numbers may legitimately be internally connected,
            # but the current registry assumes one point per ID.
            raise ValueError("Repeated pad number needs a multi-pad mapping: "+number)
        used.add(number)
        x,y=xx(at[0]),yy(at[1])
        w,h=width*MM_TO_UNITS,height*MM_TO_UNITS
        pin={"id":number,"x":x,"y":y,"role":"passive"}
        pins.append(pin)
        if pad_shape=="circle":
            art.append({"tag":"circle","attrs":{"cx":x,"cy":y,"r":round(w/2,3),
                            "fill":"#e5b66d","stroke":"#926b34","stroke-width":1.1}})
        else:
            rad=min(w,h)/2 if pad_shape=="oval" else (min(w,h)*ratio if pad_shape=="roundrect" else 1.5)
            art.append(rect_shape(x-w/2,y-h/2,w,h,rad,
                                 **{"fill":"#e5b66d","stroke":"#926b34","stroke-width":1.1}))
        if drill and pad_type in ("thru_hole","np_thru_hole"):
            art.append({"tag":"circle","attrs":{"cx":x,"cy":y,
                       "r":round(drill*MM_TO_UNITS/2,3),
                       "fill":"#334955","stroke":"#132e39","stroke-width":0.6}})
        if fine_pitch and pad_type=="smd":
            # SOIC's 1.27 mm pitch has no room for two inside number columns.
            # Put each number centrally on its own wide copper landing pad.
            art.append({"tag":"text","attrs":{
                        "x":x,"y":round(y+3.5,3),
                        "font-size":10,"fill":"#47341b","font-weight":700,
                        "text-anchor":"middle",
                        "font-family":"system-ui,Arial,sans-serif"},
                        "text":number})
            continue
        if not show_side_labels or board_footprint:
            continue
        # Print numbers *inside* the package outline, not across the silk
        # stroke or through the drilled pad. DIP row numbering stays legible
        # at reduced zoom, including two-digit numbers.
        is_left=at[0] < (minx+maxx)/2
        text_x=x+w/2+22 if is_left else x-w/2-22
        art.append({"tag":"text","attrs":{
                    "x":round(text_x,3),"y":round(y+4,3),
                    "font-size":11,"fill":"#203d47","font-weight":600,
                    "text-anchor":"start" if is_left else "end",
                    "font-family":"system-ui,Arial,sans-serif"},
                    "text":number})
    pins.sort(key=lambda p:(not p["id"].isdigit(),int(p["id"]) if p["id"].isdigit() else p["id"]))
    if board_footprint:
        subtitle="Mating footprint · physical connector geometry; not a populated board"
    elif name.startswith("SOIC-"):
        subtitle="Surface-mount · 1.27 mm pitch"
    elif name.startswith("DIP-") or name.startswith("TO-220"):
        subtitle="Through-hole · 2.54 mm pitch"
    elif name.startswith("0805"):
        subtitle="Surface-mount · 2012 metric"
    else:
        subtitle="KiCad-derived physical pad layout"
    return {
        "name":name, "category":"Board footprints" if board_footprint else "PCB footprints",
        "subtitle":subtitle,
        "size":size,"render":"kicad-footprint","pinDisplay":"none",
        "artwork":{
          "source":"KiCad official footprint library",
          "sourceUrl":source_url, "revision":revision,
          "author":attribution,"license":license_id,
          "accuracy":"Footprint geometry from pinned KiCad source; 14 SVG units/mm. Pad centres are physically scaled; not an assembled-component drawing.",
          "representation":"pcb-footprint"
        },
        "pins":pins,"art":art
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("input",type=pathlib.Path)
    p.add_argument("--id",required=True)
    p.add_argument("--name",required=True)
    p.add_argument("--source-url",required=True)
    p.add_argument("--revision",required=True)
    p.add_argument("--output",type=pathlib.Path)
    p.add_argument("--install",type=pathlib.Path,
                   help="Update a registry JSON file in place instead of printing")
    args=p.parse_args()
    if not re.fullmatch(r'[a-z][a-z0-9_-]*',args.id):
        p.error("--id must be a lowercase component identifier")
    if args.input.stat().st_size>5_000_000:
        p.error("Footprint exceeds size limit")
    definition=convert(args.input.read_text(encoding="utf-8"),args.name,args.id,
                       args.source_url,args.revision)
    if args.install:
        data=json.loads(args.install.read_text(encoding="utf-8"))
        if data["schemaVersion"]!=1:raise ValueError("Unsupported registry version")
        data["components"][args.id]=definition
        args.install.write_text(json.dumps(data,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
        print("Installed",args.id,"with",len(definition["pins"]),"pins")
    else:
        output=json.dumps(definition,indent=2,ensure_ascii=False)+"\n"
        if args.output:args.output.write_text(output,encoding="utf-8")
        else:sys.stdout.write(output)


if __name__=="__main__":
    main()
