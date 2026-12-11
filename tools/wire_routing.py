"""Deterministic orthogonal connector routing for Circuit Atlas.

Keep CLEARANCE, BEND_COST and path heuristics aligned with routing.js.
The first/last wire stubs can cross the endpoints' own component artwork;
intermediate sections avoid the 16-unit inflated component rectangles.
"""
import heapq

CLEARANCE = 16
BEND_COST = 22
EPS = 1e-7


def _compact(points):
    result = []
    for p in points:
        q = (round(p[0], 3), round(p[1], 3))
        if result and result[-1] == q:
            continue
        result.append(q)
        while len(result) > 2:
            a, b, c = result[-3:]
            if a[0] == b[0] == c[0] or a[1] == b[1] == c[1]:
                result.pop(-2)
            else:
                break
    return result


def _geometry(endpoint, by_id, registry):
    component = by_id[endpoint["component"]]
    definition = registry[component["type"]]
    pin = next(p for p in definition["pins"] if p["id"] == endpoint["pin"])
    return component, definition, (
        component["x"] + pin["x"], component["y"] + pin["y"]
    )


def _rect(component, registry, clearance=CLEARANCE):
    size = registry[component["type"]]["size"]
    return (component["x"] - clearance, component["y"] - clearance,
            component["x"] + size["w"] + clearance,
            component["y"] + size["h"] + clearance)


def _exit(geometry, others, clearance):
    part, definition, p = geometry
    x, y = p
    left, top, right, bottom = _rect(part, {part["type"]: definition}, clearance)
    options = [
        (abs(x - (part["x"] + definition["size"]["w"])), (right, y)),
        (abs(x - part["x"]), (left, y)),
        (abs(y - part["y"]), (x, top)),
        (abs(y - (part["y"] + definition["size"]["h"])), (x, bottom)),
    ]
    for _,(_,point) in sorted(enumerate(options),key=lambda t:(t[1][0],t[0])):
        if clear_segment(p,point,others):
            return point
    return min(enumerate(options), key=lambda t:(t[1][0],t[0]))[1][1]


def clear_segment(a, b, rects):
    if abs(a[1] - b[1]) < EPS:
        lo, hi = sorted((a[0], b[0]))
        return not any(
            a[1] > top + EPS and a[1] < bottom - EPS
            and hi > left + EPS and lo < right - EPS
            for left, top, right, bottom in rects
        )
    if abs(a[0] - b[0]) < EPS:
        lo, hi = sorted((a[1], b[1]))
        return not any(
            a[0] > left + EPS and a[0] < right - EPS
            and hi > top + EPS and lo < bottom - EPS
            for left, top, right, bottom in rects
        )
    return False


def _is_clear(points, rects):
    return all(clear_segment(a, b, rects) for a, b in zip(points, points[1:]))


def _quality(points):
    distance = sum(abs(a[0]-b[0]) + abs(a[1]-b[1])
                   for a, b in zip(points, points[1:]))
    return distance + BEND_COST * max(0, len(points)-2)


def _simple(a, b, rects, xs, ys):
    candidates = [
        [a,b], [a,(b[0],a[1]),b], [a,(a[0],b[1]),b]
    ]
    candidates.extend([a,(x,a[1]),(x,b[1]),b] for x in xs)
    candidates.extend([a,(a[0],y),(b[0],y),b] for y in ys)
    best,score = None,float("inf")
    for points in candidates:
        points = _compact(points)
        if not _is_clear(points,rects):
            continue
        cost = _quality(points)
        if cost < score - EPS:
            best,score=points,cost
    return best


def _search(a, b, rects, xs, ys):
    width,height=len(xs),len(ys)
    allowed = [
        not any(x > left + EPS and x < right - EPS
                and y > top + EPS and y < bottom - EPS
                for left, top, right, bottom in rects)
        for y in ys for x in xs
    ]
    try:
        start=(ys.index(a[1])*width+xs.index(a[0]),0)
        goal=ys.index(b[1])*width+xs.index(b[0])
    except ValueError:
        return None
    distances={start:0}
    previous={}
    queue=[(0,0,start)]
    sequence=1
    last=None
    while queue:
        cost,_,(cell,direction)=heapq.heappop(queue)
        if cost > distances[(cell,direction)] + EPS:
            continue
        if cell==goal:
            last=(cell,direction)
            break
        col,row=cell%width,cell//width
        for nx,ny,nd in ((col-1,row,1),(col+1,row,1),
                         (col,row-1,2),(col,row+1,2)):
            if nx<0 or nx>=width or ny<0 or ny>=height:
                continue
            other=ny*width+nx
            if not allowed[other]:
                continue
            p=(xs[col],ys[row]);q=(xs[nx],ys[ny])
            if not clear_segment(p,q,rects):
                continue
            key=(other,nd)
            alt=cost+abs(p[0]-q[0])+abs(p[1]-q[1]) + (
                BEND_COST if direction and direction!=nd else 0
            )
            if alt+EPS < distances.get(key,float("inf")):
                distances[key]=alt
                previous[key]=(cell,direction)
                heapq.heappush(queue,(alt,sequence,key))
                sequence+=1
    if last is None:
        return None
    path=[]
    while last is not None:
        cell,_=last
        path.append((xs[cell%width],ys[cell//width]))
        last=previous.get(last)
    return _compact(list(reversed(path)))


def route_wire(wire, components, registry, lane=0):
    """Return {'points': [(x,y), ...], 'routed': bool}.

    routed=False means colliding/overlapping obstacles prevented an unblocked
    route. Return a visible dashed fallback rather than dropping the wire.
    """
    clearance=CLEARANCE+8*max(0,min(6,int(lane)))
    by_id={c["id"]:c for c in components}
    f=_geometry(wire["from"],by_id,registry)
    t=_geometry(wire["to"],by_id,registry)
    start,end=f[2],t[2]
    rects=[_rect(c,registry,clearance) for c in components]
    start_obstacles=[_rect(c,registry,clearance) for c in components if c["id"]!=f[0]["id"]]
    end_obstacles=[_rect(c,registry,clearance) for c in components if c["id"]!=t[0]["id"]]
    a,b=_exit(f,start_obstacles,clearance),_exit(t,end_obstacles,clearance)
    stubs_clear=clear_segment(start,a,start_obstacles) and clear_segment(end,b,end_obstacles)
    xs=sorted(set([a[0],b[0]]+[r[0] for r in rects]+[r[2] for r in rects]))
    ys=sorted(set([a[1],b[1]]+[r[1] for r in rects]+[r[3] for r in rects]))
    middle=_simple(a,b,rects,xs,ys)
    if middle is None:
        middle=_search(a,b,rects,xs,ys)
    if middle is not None and stubs_clear:
        return {"points":_compact([start,*middle,end]),"routed":True}
    halfway=(a[0]+b[0])/2
    return {"points":_compact([start,a,(halfway,a[1]),
                               (halfway,b[1]),b,end]),"routed":False}


def svg_path(points):
    return " ".join(("M" if i==0 else "L")+str(x)+" "+str(y)
                    for i,(x,y) in enumerate(points))
