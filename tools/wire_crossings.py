"""Insulated SVG bridge glyphs at orthogonal visual wire crossings.

A visual intersection is never an electrical junction. Only explicit document
connections and component-defined conductive nets determine circuit topology.
This module mirrors crossings.js for browser/Python vector parity.
"""
RADIUS=8
GAP=2
EPS=1e-7


def _round(value):
    return round(value,3)


def _point(point):
    return f"{float(_round(point[0])):g} {float(_round(point[1])):g}"


def _axis(a,b):
    if abs(a[1]-b[1])<EPS:
        return "h"
    if abs(a[0]-b[0])<EPS:
        return "v"
    return None


def _segments(route):
    result=[]
    points=route.get("points",[])
    for i in range(1,len(points)):
        a,b=points[i-1],points[i]
        axis=_axis(a,b)
        if axis and abs((b[0]-a[0]) if axis=="h" else (b[1]-a[1]))>EPS:
            result.append({"a":a,"b":b,"axis":axis,"index":i})
    return result


def _intersection(a,b):
    if a["axis"]==b["axis"]:
        dim=0 if a["axis"]=="v" else 1
        varying=1-dim
        if abs(a["a"][dim]-b["a"][dim])>=EPS:
            return None
        length=(min(max(a["a"][varying],a["b"][varying]),
                    max(b["a"][varying],b["b"][varying])) -
                max(min(a["a"][varying],a["b"][varying]),
                    min(b["a"][varying],b["b"][varying])))
        return {"overlap":length} if length>GAP else None
    h=a if a["axis"]=="h" else b
    v=a if a["axis"]=="v" else b
    x,y=v["a"][0],h["a"][1]
    margin=RADIUS+GAP
    def interior(n,a,b):
        return min(a,b)+margin-EPS<n<max(a,b)-margin+EPS
    if interior(x,h["a"][0],h["b"][0]) and interior(y,v["a"][1],v["b"][1]):
        return {"x":_round(x),"y":_round(y)}
    return None


SHARED_STUB_ALLOWANCE=36


def _shared_pad_allowance(route, a, other_route, b):
    """A short coincident run leaving the same physical pin is unavoidable."""
    def terminals(r, segment):
        out=[]
        if segment["index"]==1:
            out.append(segment["a"])
        if segment["index"]==len(r.get("points",[]))-1:
            out.append(segment["b"])
        return out
    return (SHARED_STUB_ALLOWANCE if any(
        abs(p[0]-q[0])<EPS and abs(p[1]-q[1])<EPS
        for p in terminals(route,a) for q in terminals(other_route,b)) else 0)


def decorate(routes):
    """Produce display paths, knockout-backed arch paths, and overlap reports."""
    result=[]
    for i,route in enumerate(routes):
        points=route.get("points",[])
        bridges=[]
        overlaps=[]
        for j in range(i):
            for segment in _segments(route):
                for prior in _segments(routes[j]):
                    match=_intersection(segment,prior)
                    if match is None:
                        continue
                    if "overlap" in match:
                        excess=_round(max(0,match["overlap"]-
                                        _shared_pad_allowance(route,segment,routes[j],prior)))
                        if excess>GAP:
                            overlaps.append({"with":j,"segment":segment["index"],
                                             "length":excess})
                    else:
                        bridges.append({"with":j,"segment":segment["index"],
                                        "x":match["x"],"y":match["y"]})
        d="M"+_point(points[0]) if points else ""
        arches=[]
        for s in range(1,len(points)):
            start,end=points[s-1],points[s]
            axis=_axis(start,end)
            wanted=[bridge for bridge in bridges if bridge["segment"]==s]
            coord=lambda value:value["x"] if axis=="h" else value["y"]
            initial=start[0] if axis=="h" else start[1]
            terminal=end[0] if axis=="h" else end[1]
            sign=1 if terminal>initial else -1
            wanted.sort(key=lambda bridge:coord(bridge)*sign)
            previous=float("-inf")
            for bridge in wanted:
                distance=abs(coord(bridge)-initial)
                if distance-previous<2*RADIUS+GAP:
                    continue
                previous=distance
                if axis=="h":
                    before=(bridge["x"]-sign*RADIUS,start[1])
                    after=(bridge["x"]+sign*RADIUS,start[1])
                    control=(bridge["x"],start[1]-2*RADIUS)
                else:
                    before=(start[0],bridge["y"]-sign*RADIUS)
                    after=(start[0],bridge["y"]+sign*RADIUS)
                    control=(start[0]+2*RADIUS,bridge["y"])
                arc="M"+_point(before)+" Q"+_point(control)+" "+_point(after)
                d+=" L"+_point(before)+" Q"+_point(control)+" "+_point(after)
                arches.append(arc)
            d+=" L"+_point(end)
        result.append({"d":d,"arches":arches,"bridges":bridges,
                       "overlaps":overlaps})
    return result
