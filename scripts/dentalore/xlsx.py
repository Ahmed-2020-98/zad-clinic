# Minimal .xlsx reader (stdlib only): prints each sheet's name, size and first rows.
import sys, zipfile, re
import xml.etree.ElementTree as ET
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"

def load(path):
    z = zipfile.ZipFile(path)
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    target = {r.get("Id"): r.get("Target") for r in rels}
    sheets = []
    for s in wb.find("m:sheets", NS):
        t = target[s.get(RNS)].lstrip("/")
        t = t if t.startswith("xl/") else "xl/" + t
        rows = []
        for row in ET.fromstring(z.read(t)).iter("{%s}row" % NS["m"]):
            cells = {}
            for i, c in enumerate(row.findall("m:c", NS)):
                ref = c.get("r")
                col = re.match(r"[A-Z]+", ref).group() if ref else "C%02d" % i
                v = c.find("m:v", NS)
                txt = v.text if v is not None else "".join(x.text or "" for x in c.iter("{%s}t" % NS["m"]))
                if c.get("t") == "s" and txt is not None:
                    txt = shared[int(txt)]
                cells[col] = txt
            rows.append(cells)
        sheets.append((s.get("name"), rows))
    return sheets

if __name__ == "__main__":
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 3
    for name, rows in load(sys.argv[1]):
        print(f"== {name}: {len(rows)} rows")
        for r in rows[:n]:
            print("  ", " | ".join(f"{k}={v}" for k, v in sorted(r.items(), key=lambda kv: (len(kv[0]), kv[0])) if v))
