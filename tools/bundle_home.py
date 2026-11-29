"""Bundle the split home page parts into home/home.css and home/home.js and update index.html.

Run from anywhere:  python -I tools/bundle_home.py
Source stays split (home/css/*.css, home/js/*.js, home/words.js). The ordered part lists live in the
loader between the bundle markers in index.html (parts JSON), so edit them there. Idempotent.
Open index.html?dev=1 to load the split files instead of the bundles.
"""
import hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, "index.html")

CSS_RE = re.compile(r"<!-- bundle:css -->.*?<!-- /bundle -->", re.S)
JS_RE = re.compile(r"<!-- bundle:js -->.*?<!-- /bundle -->", re.S)
PARTS_RE = re.compile(r"/\*parts\*/(\{.*?\})/\*end\*/", re.S)


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8", newline="") as f:
        return f.read().replace("\r\n", "\n")


def write(path, text):
    with open(os.path.join(ROOT, path), "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def short_hash(text):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:8]


def parts_from(html, block_re, loader_key, tag_re, skip=()):
    m = block_re.search(html)
    if not m:
        sys.exit("bundle markers missing in index.html")
    block = m.group(0)
    p = PARTS_RE.search(block)
    if p:
        return json.loads(p.group(1))[loader_key]
    # first run: read the plain tag list
    return [h for h in tag_re.findall(html) if h not in skip]


def main():
    html = read("index.html")
    css_tag = re.compile(r'<link rel="stylesheet" href="(home/css/[^"?]+)[^"]*">')
    js_tag = re.compile(r'<script src="(home/[^"?]+)[^"]*" defer></script>')

    css_parts = parts_from(html, CSS_RE, "css", css_tag, skip=("home/css/print.css",))
    js_parts = parts_from(html, JS_RE, "js", js_tag)
    if "home/js/prefetch.js" not in js_parts:
        js_parts.append("home/js/prefetch.js")
    if "home/words.js" in js_parts:
        js_parts.remove("home/words.js")
    js_parts.insert(0, "home/words.js")

    css = ""
    for p in css_parts:
        body = read(p).replace('url("../../assets/', 'url("../assets/').replace("url('../../assets/", "url('../assets/").replace("url(../../assets/", "url(../assets/")
        css += "/* %s */\n%s\n" % (os.path.basename(p), body.rstrip("\n"))
    js = ""
    for p in js_parts:
        js += "/* %s */\n%s\n;\n" % (os.path.basename(p), read(p).rstrip("\n"))
    write("home/home.css", css)
    write("home/home.js", js)
    cv, jv = short_hash(css), short_hash(js)

    parts_json = json.dumps({"css": css_parts, "js": js_parts}, separators=(",", ":"))
    css_block = (
        "<!-- bundle:css -->\n"
        "<script>(function(){var dev=/[?&]dev=1/.test(location.search),P=/*parts*/%s/*end*/;"
        "if(dev)P.css.forEach(function(f){document.write('<link rel=\"stylesheet\" href=\"'+f+'\">')});"
        "else document.write('<link rel=\"stylesheet\" href=\"home/home.css?v=%s\">')})()</script>\n"
        "<noscript><link rel=\"stylesheet\" href=\"home/home.css?v=%s\"></noscript>\n"
        "<!-- /bundle -->"
    ) % (parts_json, cv, cv)
    js_block = (
        "<!-- bundle:js -->\n"
        "<script>(function(){var dev=/[?&]dev=1/.test(location.search),P=/*parts*/%s/*end*/;"
        "if(dev)P.js.forEach(function(f){document.write('<script src=\"'+f+'\" defer><\\/script>')});"
        "else document.write('<script src=\"home/home.js?v=%s\" defer><\\/script>')})()</script>\n"
        "<!-- /bundle -->"
    ) % (parts_json, jv)
    html = CSS_RE.sub(lambda m: css_block, html)
    html = JS_RE.sub(lambda m: js_block, html)
    write("index.html", html)
    print("home.css %d bytes (v=%s), home.js %d bytes (v=%s)" % (len(css.encode()), cv, len(js.encode()), jv))


main()
