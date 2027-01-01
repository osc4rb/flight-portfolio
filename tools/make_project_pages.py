"""Writes projects/<page>.html, one thin page per home.projects item that has a `page` in site.js.
The words are drawn by home/case.js; only the title and the link preview are written here.
Run after changing a project's title, text or page, or a version tag below: python -I -X utf8 tools/make_project_pages.py"""
import html, json, pathlib, subprocess

SITE, FRONT, CASE_CSS, CASE_JS = 'f49', '11', '1', '1'
root = pathlib.Path(__file__).resolve().parent.parent
js = ("const vm=require('vm'),fs=require('fs');const window={};window.window=window;const c=vm.createContext(window);"
      "try{vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c)}catch(e){if(!window.FLIGHT_SITE)throw e}"   # its tail needs a page
      "process.stdout.write(JSON.stringify(window.FLIGHT_SITE.home.projects.filter(p=>p.page).map(p=>[p.page,p.title,p.text])))")
run = subprocess.run(['node', '-e', js, str(root / 'site.js')], capture_output=True, text=True, encoding='utf-8')
if run.returncode:
    raise SystemExit(run.stderr)
out = root / 'projects'
out.mkdir(exist_ok=True)
for page, title, text in json.loads(run.stdout):
    t, x = html.escape(title), html.escape(text)
    (out / f'{page}.html').write_text(f'''<!doctype html>
<html lang="en" class="case-page scrolled" data-page="{page}">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t} · Oscar Basaula</title>
<meta name="description" content="{x}">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{x}">
<meta property="og:type" content="article">
<meta property="og:url" content="https://osc4rb.github.io/flight-portfolio/projects/{page}.html">
<meta property="og:image" content="https://osc4rb.github.io/flight-portfolio/assets/og-cover.jpg">
<meta name="theme-color" content="#100F0F">
<link rel="icon" href="../assets/favicon.svg">
<link rel="stylesheet" href="../home/front.css?v={FRONT}">
<link rel="stylesheet" href="../home/case.css?v={CASE_CSS}">
</head>
<body>
<header class="bar" id="bar">
  <a class="me" href="../index.html"></a>
  <nav class="tabs" aria-label="Sections"></nav>
</header>
<main class="case"></main>
<script src="../site.js?v={SITE}"></script>
<script src="../home/case.js?v={CASE_JS}"></script>
</body>
</html>
''', encoding='utf-8', newline='\n')
    print(page)
