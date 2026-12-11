#!/usr/bin/env python3
"""Circuit Atlas agent harness. Standard-library only; no network access."""
import argparse
import html
import json
import math
import pathlib
import sys

PINS = {
    "uno": ([("D"+str(i),220,28+i*19) for i in range(14)] +
            [("A"+str(i),10,95+i*24) for i in range(6)] +
            [("5V",10,260),("GND",10,286)]),
    "breadboard": [("R"+str(i+1),22+(i%10)*29,35 if i<10 else 145) for i in range(20)],
    "led": [("A",8,40),("K",84,40)],
    "resistor": [("1",5,27),("2",105,27)],
    "button": [("1",8,40),("2",92,40)],
}
SIZES = {"uno":(230,320),"breadboard":(310,180),"led":(92,80),"resistor":(110,55),"button":(100,80)}
NAMES = {"uno":"Arduino Uno (schematic-style)","breadboard":"Breadboard (simplified)","led":"LED","resistor":"Resistor","button":"Pushbutton"}

def validate(data):
    errors=[]
    if not isinstance(data,dict):
        return ["Root must be an object"]
    if data.get("version")!=1: errors.append("version must be 1")
    cs=data.get("components")
    ws=data.get("connections")
    if not isinstance(cs,list): return errors+["components must be an array"]
    if not isinstance(ws,list): return errors+["connections must be an array"]
    seen={}
    for i,c in enumerate(cs):
        where=f"components[{i}]"
        if not isinstance(c,dict): errors.append(where+" must be an object");continue
        ident=c.get("id")
        kind=c.get("type")
        if not isinstance(ident,str) or not ident: errors.append(where+".id must be a nonempty string")
        elif ident in seen: errors.append(where+".id is duplicated")
        if kind not in PINS: errors.append(where+".type is unsupported")
        for axis in ("x","y"):
            value=c.get(axis)
            if not isinstance(value,(int,float)) or isinstance(value,bool) or not math.isfinite(value):
                errors.append(where+"."+axis+" must be finite")
        if isinstance(ident,str) and ident: seen[ident]=c
    edges=set()
    for i,w in enumerate(ws):
        where=f"connections[{i}]"
        if not isinstance(w,dict): errors.append(where+" must be an object");continue
        ends=[]
        for side in ("from","to"):
            end=w.get(side)
            if not isinstance(end,dict): errors.append(where+"."+side+" must be an object");continue
            component=end.get("component"); pin=end.get("pin")
            if component not in seen: errors.append(where+"."+side+" references unknown component")
            elif seen[component].get("type") in PINS and pin not in {p[0] for p in PINS[seen[component]["type"]]}:
                errors.append(where+"."+side+" references unknown pin")
            if not isinstance(pin,str): errors.append(where+"."+side+".pin must be a string")
            ends.append((component,pin))
        if len(ends)==2:
            if ends[0]==ends[1]: errors.append(where+" connects a pin to itself")
            edge=tuple(sorted(ends,key=str))
            if edge in edges: errors.append(where+" duplicates a connection")
            edges.add(edge)
        color=w.get("color","#c45138")
        if not isinstance(color,str) or not (len(color) in (4,7) and color.startswith("#") and all(ch in "0123456789abcdefABCDEF" for ch in color[1:])):
            errors.append(where+".color must be a hex color")
    return errors

def render(data):
    errors=validate(data)
    if errors: raise ValueError("\n".join(errors))
    out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 700" width="1000" height="700">',
         '<rect width="1000" height="700" fill="#f7f8fa"/>']
    byid={c["id"]:c for c in data["components"]}
    def pin(endpoint):
        c=byid[endpoint["component"]]
        p=next(p for p in PINS[c["type"]] if p[0]==endpoint["pin"])
        return (c["x"]+p[1],c["y"]+p[2])
    for w in data["connections"]:
        a=pin(w["from"]);b=pin(w["to"]);middle=(a[0]+b[0])/2
        out.append(f'<path d="M{a[0]} {a[1]} L{middle} {a[1]} L{middle} {b[1]} L{b[0]} {b[1]}" fill="none" stroke="{w.get("color","#c45138")}" stroke-width="3"/>')
    for c in data["components"]:
        kind=c["type"];width,height=SIZES[kind]
        out.append(f'<g id="{html.escape(c["id"],quote=True)}" transform="translate({c["x"]} {c["y"]})">')
        fill="#087b91" if kind=="uno" else "#f4f1e8" if kind=="breadboard" else "#e4e9ef"
        out.append(f'<rect width="{width}" height="{height}" rx="9" fill="{fill}" stroke="#324c5b" stroke-width="2"/>')
        if kind=="uno":
            out.extend(['<rect x="28" y="45" width="75" height="100" rx="5" fill="#172b36"/>','<rect x="30" y="190" width="60" height="45" rx="4" fill="#283844"/>','<text x="115" y="74" font-size="24" fill="white">UNO</text>'])
        if kind=="breadboard":
            out.append('<rect x="8" y="77" width="294" height="25" fill="#d8d3c7"/>')
            out.extend(f'<circle cx="{22+i*29}" cy="{50+j*27}" r="3" fill="#6d7780"/>' for i in range(10) for j in range(4))
        if kind=="led":
            out.extend(['<path d="M30 18L65 40 30 62Z" fill="#d34b4b" stroke="#7a2525" stroke-width="2"/>','<path d="M65 17V63 M8 40H30 M65 40H84" stroke="#26333a" stroke-width="3"/>'])
        if kind=="resistor":out.append('<path d="M5 27H25L34 14 46 40 58 14 70 40 82 27H105" fill="none" stroke="#a86a29" stroke-width="3"/>')
        if kind=="button":out.append('<path d="M8 40H34 M66 40H92 M34 40L66 22 M50 12V22" stroke="#253e4b" stroke-width="3" fill="none"/>')
        ink="white" if kind=="uno" else "#1b3440"
        out.append(f'<text x="9" y="15" font-size="11" fill="{ink}" font-family="system-ui,sans-serif">{html.escape(NAMES[kind])}</text>')
        for name,x,y in PINS[kind]:
            out.append(f'<circle cx="{x}" cy="{y}" r="5" fill="#f8c45b" stroke="#755f27" stroke-width="1.5"/>')
            if kind=="uno":out.append(f'<text x="{x-37 if x>100 else x+10}" y="{y+4}" font-size="10" fill="white" font-family="system-ui,sans-serif">{name}</text>')
        out.append('</g>')
    out.append('</svg>')
    return "\n".join(out)+"\n"

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command",choices=["validate","render","pins"])
    parser.add_argument("file",nargs="?",help="Diagram JSON path")
    parser.add_argument("-o","--output",help="SVG output path")
    args=parser.parse_args()
    if args.command=="pins":
        print(json.dumps({k:[{"id":name,"x":x,"y":y} for name,x,y in v] for k,v in PINS.items()},indent=2));return 0
    if not args.file:parser.error("diagram file required")
    try:
        data=json.loads(pathlib.Path(args.file).read_text(encoding="utf-8"))
        errors=validate(data)
        if errors:
            for error in errors:print("ERROR:",error,file=sys.stderr)
            return 1
        if args.command=="validate":print("Valid diagram:",len(data["components"]),"components,",len(data["connections"]),"connections")
        else:
            svg=render(data)
            if args.output:pathlib.Path(args.output).write_text(svg,encoding="utf-8");print(args.output)
            else:sys.stdout.write(svg)
        return 0
    except (OSError,ValueError,TypeError) as exc:
        print("ERROR:",exc,file=sys.stderr);return 1

if __name__=="__main__":sys.exit(main())
