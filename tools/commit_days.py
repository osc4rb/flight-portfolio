"""commit_days.py - each tool's commits per day, from GitHub, for world/sites/building.html.

Run: python -I tools/commit_days.py   (needs the gh CLI, signed in or not: the repos are public)
Writes world/sites/data/commits.json: { "<repo>[/<path>]": { "YYYY-MM-DD": n, ... } }.
The list of repos is site.js -> world.sites.building.repos; it is repeated here so this runs without JavaScript.
"""
import json, os, subprocess, collections

REPOS = ['squad-tools/bullets', 'martinson-coaching-match', 'squad-tools', 'flight-portfolio']
OWNER = 'osc4rb'
out = {}
for spec in REPOS:
    repo, _, path = spec.partition('/')
    q = f'repos/{OWNER}/{repo}/commits?per_page=100' + (f'&path={path}' if path else '')
    days = subprocess.run(['gh', 'api', '--paginate', q, '--jq', '.[].commit.author.date[0:10]'], capture_output=True, text=True, check=True).stdout.split()
    out[spec] = dict(sorted(collections.Counter(days).items()))
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'world', 'sites', 'data', 'commits.json')
with open(dst, 'w', encoding='utf-8') as f:
    json.dump(out, f, indent=1)
print({k: sum(v.values()) for k, v in out.items()})
