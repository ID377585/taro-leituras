"""Build an isolated local migration directory from a privately exported SQL history.
Never use the generated migrations in a hosted database. No production rows are needed.
"""
import argparse,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('source',type=Path,help='directory with privately exported history-*.json')
p.add_argument('destination',type=Path,help='new disposable local project migrations directory')
a=p.parse_args()
if a.destination.exists() and any(a.destination.iterdir()):
    raise SystemExit('Destination must be empty')
rows=sorted([row for f in a.source.glob('history-*.json') for row in json.loads(f.read_text())],key=lambda row:row['version'])
if not rows or len(rows)!=len({row['version'] for row in rows}):raise SystemExit('Missing or duplicate versions')
a.destination.mkdir(parents=True,exist_ok=True)
for row in rows:
    version,name,s=row['version'],row['name'],row['sql']
    if not re.fullmatch(r'[0-9]{14}',version) or not re.fullmatch(r'[a-z0-9_]+',name):raise ValueError('Invalid migration identity')
    if version=='20260705152111':
        s=s[:s.index('select cron.schedule(')]+'-- Local only: omit hosted webhook schedule.\n'
    if version=='20261209230222':
        s='-- Local only: omit background maintenance schedule.\n'
    if version=='20261209223925':
        s='-- Local only: recreate catalog price prerequisite without calling Stripe.\nupdate public.plans set price_cents=case period_months when 1 then 12000 when 3 then 27400 when 12 then 120000 end where period_months in (1,3,12);\n'+s
    if re.search(r'net\.http|cron\.schedule|copy\s+.*program|create\s+subscription|dblink\s*\(',s,re.I):
        raise ValueError('External or privileged action must be reviewed: '+version)
    target=a.destination/(version+'_'+name+'.sql')
    target.write_text(s+'\n')
    target.chmod(0o600)
print('Local migration files:',len(rows))
