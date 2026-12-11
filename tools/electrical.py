"""Conservative topology-only electrical rules; no current or analog simulation."""
import json
from collections import defaultdict, deque


def _rail(pin):
    name = pin.get("signal") or pin["id"]
    return "5V" if name in ("5V", "+5V") else name if name in ("GND", "3V3") else None


def analyze_electrical(diagram, parts, graph):
    membership = {(m["component"], m["pin"]): n["id"]
                  for n in graph["nets"] for m in n["members"]}

    def net_of(component, pin):
        return membership.get((component, pin),
                              "isolated:" + json.dumps([component, pin], separators=(",", ":")))

    boards = [p for p in diagram["components"]
              if p["type"] == "uno" or parts[p["type"]].get("powerPins")]
    by_net = defaultdict(list)
    by_board = {}
    for board in boards:
        contacts = []
        for pin in parts[board["type"]]["pins"]:
            rail = _rail(pin)
            if rail is None:
                continue
            entry = dict(component=board["id"], pin=pin["id"], rail=rail,
                         net=net_of(board["id"], pin["id"]))
            contacts.append(entry)
            by_net[entry["net"]].append(entry)
        by_board[board["id"]] = contacts

    issues = []
    bad = set()

    def loc(entry):
        return entry["component"] + "." + entry["pin"]

    def endpoint(entry):
        return dict(component=entry["component"], pin=entry["pin"])

    for net, entries in sorted(by_net.items()):
        entries.sort(key=lambda x: (x["component"], x["pin"]))
        ground = next((x for x in entries if x["rail"] == "GND"), None)
        five = next((x for x in entries if x["rail"] == "5V"), None)
        three = next((x for x in entries if x["rail"] == "3V3"), None)
        supply = five or three
        if ground and supply:
            bad.add(net)
            issues.append(dict(severity="error", code="POWER_SHORT", endpoints=[endpoint(supply), endpoint(ground)],
                               message=f"Power short: {supply['rail']} ({loc(supply)}) "
                                       f"is directly connected to GND ({loc(ground)})."))
        elif five and three:
            bad.add(net)
            issues.append(dict(severity="error", code="POWER_RAIL_CONFLICT", endpoints=[endpoint(three), endpoint(five)],
                               message=f"Voltage rail conflict: 3V3 ({loc(three)}) "
                                       f"is directly connected to 5V ({loc(five)})."))

    reported_leds = set()
    for led in (p for p in diagram["components"] if p["type"] == "led"):
        a, k = net_of(led["id"], "A"), net_of(led["id"], "K")
        warned = False
        for board in boards:
            contacts = by_board[board["id"]]
            ground = next((x for x in contacts if x["rail"] == "GND"), None)
            if not ground:
                continue
            for voltage in ("5V", "3V3"):
                supply = next((x for x in contacts if x["rail"] == voltage), None)
                if (not supply or supply["net"] == ground["net"]
                        or supply["net"] in bad or ground["net"] in bad):
                    continue
                if a == supply["net"] and k == ground["net"]:
                    issues.append(dict(severity="warning", code="LED_NO_LIMITING_RESISTOR", endpoints=[endpoint(supply), endpoint(ground), dict(component=led["id"], pin="A"), dict(component=led["id"], pin="K")],
                                       message=f"Bare LED {led['id']} is directly across "
                                               f"{board['id']} {voltage} and GND without "
                                               "a series current-limiting resistor."))
                    warned = True
                    break
                if a == ground["net"] and k == supply["net"]:
                    issues.append(dict(severity="warning", code="LED_REVERSED", endpoints=[endpoint(supply), endpoint(ground), dict(component=led["id"], pin="A"), dict(component=led["id"], pin="K")],
                                       message=f"LED {led['id']} is reverse-connected across "
                                               f"{board['id']} {voltage} and GND (anode at GND)."))
                    warned = True
                    break
            if warned:
                reported_leds.add(led["id"])
                break

    # Search hypothetical button closures rather than all 2^N states.
    # The shortest path is the minimum set of simultaneous button presses.
    adjacency = defaultdict(list)
    for button in sorted((p for p in diagram["components"] if p["type"] == "button"),
                         key=lambda p: p["id"]):
        a, b = net_of(button["id"], "1"), net_of(button["id"], "2")
        if a == b:
            continue
        adjacency[a].append((button["id"], b))
        adjacency[b].append((button["id"], a))
    for edges in adjacency.values():
        edges.sort()

    def shortest_closures(start, end):
        queue = deque([(start, ())])
        seen = {start}
        while queue:
            net, via = queue.popleft()
            if len(via) >= 4:
                continue
            for button, to in adjacency[net]:
                if to in seen:
                    continue
                path = via + (button,)
                if to == end:
                    return path
                seen.add(to)
                queue.append((to, path))
        return None

    def rail_contacts(rail):
        return [(net, next(x for x in entries if x["rail"] == rail))
                for net, entries in sorted(by_net.items())
                if any(x["rail"] == rail for x in entries)]

    # A normally-open switch can connect either LED terminal to a rail.
    # The LED itself is not a conductive bridge between its two terminals.
    def closure_path(first, second):
        return () if first == second else shortest_closures(first, second)

    def conditional_led_path(supply, ground, anode, cathode):
        first = closure_path(supply, anode)
        second = closure_path(cathode, ground)
        if first is None or second is None:
            return None
        combined = tuple(sorted(set(first + second)))
        return combined if 0 < len(combined) <= 4 else None

    for led in (p for p in diagram["components"] if p["type"] == "led"):
        if led["id"] in reported_leds:
            continue
        anode, cathode = net_of(led["id"], "A"), net_of(led["id"], "K")
        if anode == cathode:
            continue
        found = False
        for board in boards:
            contacts = by_board[board["id"]]
            ground = next((x for x in contacts if x["rail"] == "GND"), None)
            if not ground or ground["net"] in bad:
                continue
            for voltage in ("5V", "3V3"):
                supply = next((x for x in contacts if x["rail"] == voltage), None)
                if not supply or supply["net"] in bad or supply["net"] == ground["net"]:
                    continue
                for polarity, first, second, code in (
                    ("forward", anode, cathode, "SWITCH_LED_NO_LIMITING_RESISTOR"),
                    ("reverse", cathode, anode, "SWITCH_LED_REVERSED"),
                ):
                    via = conditional_led_path(supply["net"], ground["net"], first, second)
                    if via is None:
                        continue
                    detail = ("without a series current-limiting resistor"
                              if polarity == "forward" else
                              "with reversed polarity (anode at GND)")
                    issues.append(dict(severity="warning", code=code,
                                       endpoints=[endpoint(supply), endpoint(ground), dict(component=led["id"], pin="A"), dict(component=led["id"], pin="K")], switches=list(via),
                                       message=f"Switch-dependent LED hazard: pressing "
                                               f"{' and '.join(via)} connects {led['id']} "
                                               f"across {board['id']} {voltage}/GND {detail}."))
                    found = True
                    break
                if found:
                    break
            if found:
                break

    for supply, target, code in (
        ("5V", "GND", "SWITCH_POWER_SHORT"),
        ("3V3", "GND", "SWITCH_POWER_SHORT"),
        ("5V", "3V3", "SWITCH_RAIL_CONFLICT"),
    ):
        for anet, a in rail_contacts(supply):
            for bnet, b in rail_contacts(target):
                if anet == bnet or anet in bad or bnet in bad:
                    continue
                via = shortest_closures(anet, bnet)
                if via is None:
                    continue
                kind = "power short" if target == "GND" else "voltage rail conflict"
                issues.append(dict(severity="warning", code=code,
                                   endpoints=[endpoint(a), endpoint(b)], switches=list(via),
                                   message=f"Switch-dependent {kind}: pressing "
                                           f"{' and '.join(via)} connects {supply} "
                                           f"({loc(a)}) to {target} ({loc(b)})."))
    return issues
