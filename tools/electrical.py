"""Conservative topology-only electrical rules; no current or analog simulation."""
import json
from collections import defaultdict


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

    for net, entries in sorted(by_net.items()):
        entries.sort(key=lambda x: (x["component"], x["pin"]))
        ground = next((x for x in entries if x["rail"] == "GND"), None)
        five = next((x for x in entries if x["rail"] == "5V"), None)
        three = next((x for x in entries if x["rail"] == "3V3"), None)
        supply = five or three
        if ground and supply:
            bad.add(net)
            issues.append(dict(severity="error", code="POWER_SHORT",
                               message=f"Power short: {supply['rail']} ({loc(supply)}) "
                                       f"is directly connected to GND ({loc(ground)})."))
        elif five and three:
            bad.add(net)
            issues.append(dict(severity="error", code="POWER_RAIL_CONFLICT",
                               message=f"Voltage rail conflict: 3V3 ({loc(three)}) "
                                       f"is directly connected to 5V ({loc(five)})."))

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
                    issues.append(dict(severity="warning", code="LED_NO_LIMITING_RESISTOR",
                                       message=f"Bare LED {led['id']} is directly across "
                                               f"{board['id']} {voltage} and GND without "
                                               "a series current-limiting resistor."))
                    warned = True
                    break
                if a == ground["net"] and k == supply["net"]:
                    issues.append(dict(severity="warning", code="LED_REVERSED",
                                       message=f"LED {led['id']} is reverse-connected across "
                                               f"{board['id']} {voltage} and GND (anode at GND)."))
                    warned = True
                    break
            if warned:
                break
    return issues
