#!/usr/bin/env python3
"""Seed an explicitly marked, empty, isolated T8B demonstration database only.

Run after the actual local backend has migrated the dedicated demo database.
Generated passwords remain in the private runtime, never in this catalogue.
"""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import urllib.error
import urllib.request
import uuid
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]


def validate_state(path):
    if stat.S_IMODE(path.stat().st_mode) != 0o600 or path.stat().st_uid != os.getuid():
        raise ValueError('Demo state must be an owner-only file')
    s = json.loads(path.read_text()); runtime = path.parent.resolve()
    if s.get('purpose') != 'T8B_DEMONSTRATION':
        raise ValueError('Explicit T8B_DEMONSTRATION state is required; test fixtures are not a demo target')
    if not runtime.name.startswith('campuscore-t8b-live-') or Path(s['runtime']).resolve() != runtime:
        raise ValueError('Unexpected private T8B runtime')
    allowed = runtime.parent == Path('/tmp').resolve() or (
        runtime.parent.parent == Path.home()/'Library/Application Support/CampusCore'
        and runtime.parent.name.startswith('T8B-demo-'))
    if not allowed or Path(s['data']).resolve() != runtime/'postgres-data':
        raise ValueError('Only a dedicated private demo cluster is accepted')
    if not re.fullmatch(r'campuscore_t8b_live_[a-f0-9]{32}_test', s['applicationDatabase']):
        raise ValueError('Unexpected demo database name')
    if (runtime/'postgres-data/t8b-disposable-live-database').read_text() != s['applicationDatabase']:
        raise ValueError('Private demo database marker does not match')
    return s


def sql(s, statement):
    env = {'PATH': os.environ.get('PATH', ''), 'PGPASSWORD': s['dbPassword']}
    result = subprocess.run([str(Path(s['pgBin'])/'psql'), '-X', '-w', '-h', '127.0.0.1', '-p', str(s['pgPort']),
        '-U', 't8b_bootstrap', '-d', s['applicationDatabase'], '-At', '-v', 'ON_ERROR_STOP=1'],
        input=statement, text=True, capture_output=True, env=env, timeout=20)
    if result.returncode: raise RuntimeError('Private demo SQL failed; inspect the private PostgreSQL log')
    return result.stdout.strip()


def api(s, method, route, data=None, token=None):
    request = urllib.request.Request(f"http://127.0.0.1:{s['backendPort']}/api/v1/{route}", method=method,
        headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer '+token} if token else {})},
        data=json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.urlopen(request, timeout=20) as response: return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f'Demo API {method} {route} returned {error.code}') from None


def private_json(path, value):
    # Create with private permissions before writing credentials.
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w') as file: json.dump(value, file, indent=2)


def seed(path, catalogue):
    s = validate_state(path)
    if Path(sql(s, 'SHOW data_directory;')).resolve() != Path(s['data']).resolve():
        raise ValueError('Actual PostgreSQL server is not the private demo cluster')
    if sql(s, 'SELECT (SELECT count(*) FROM users)+(SELECT count(*) FROM faculties)+(SELECT count(*) FROM facility_bookings);') != '0':
        raise ValueError('Demo seeding requires an empty database; existing data will never be replaced')
    quote = lambda value: "'" + str(value).replace("'", "''") + "'"
    faculties = {}; actors = {}; facilities = {}; saved = []
    zone = ZoneInfo('Asia/Colombo'); today = datetime.now(zone).date()
    for spec in catalogue['users']:
        if spec['key'] != 'system' and not faculties:
            for faculty in catalogue['faculties']:
                value = api(s, 'POST', 'faculties', {'name': faculty['name']}, actors['system']['token'])
                degree = api(s, 'POST', 'degrees', {'name': faculty['degree'], 'facultyId': value['id']}, actors['system']['token'])
                batch = api(s, 'POST', 'batches', {'name': faculty['batch'], 'year': str(today.year), 'degreeId': degree['id']}, actors['system']['token'])
                faculties[faculty['key']] = {**value, 'batchId': batch['id']}
        faculty = faculties.get(spec.get('faculty')); invitation = str(uuid.uuid4()); password = secrets.token_urlsafe(24)
        hash_value = hashlib.sha256(invitation.encode()).hexdigest()
        faculty_id = quote(faculty['id']) if faculty else 'NULL'
        batch_id = quote(faculty['batchId']) if faculty and spec['role'] in ('MAIN_REP','SUB_REP','STUDENT') else 'NULL'
        sql(s, 'INSERT INTO magic_link_tokens(token_hash,email,assigned_role,faculty_id,batch_id,expires_at) VALUES ('+
            ','.join([quote(hash_value),quote(spec['email']),quote(spec['role']),faculty_id,batch_id,"now()+interval '1 hour'"])+');')
        auth = api(s, 'POST', 'auth/magic-link/redeem', {'token': invitation, 'firstName': spec['firstName'], 'lastName': spec['lastName'], 'password': password})
        actors[spec['key']] = {**spec, 'password': password, 'token': auth['accessToken']}
    for spec in catalogue['facilities']:
        payload = {k:spec[k] for k in ('name','location','description','capacity')}
        payload['facultyId'] = faculties[spec['faculty']]['id']
        facilities[spec['key']] = api(s, 'POST', 'facilities', payload, actors['system']['token'])
    for spec in catalogue['bookings']:
        actor = actors[spec['user']]; room = facilities[spec['facility']]
        start = datetime.combine(today+timedelta(days=spec['day']), datetime.min.time(),zone).replace(hour=spec['hour'])
        end = start+timedelta(hours=1)
        body = {'facilityId':room['id'],'purpose':spec['purpose'],'startTime':start.astimezone(timezone.utc).isoformat(),'endTime':end.astimezone(timezone.utc).isoformat()}
        booking = api(s,'POST','bookings',body,actor['token'])
        status = spec['status']
        if status in ('APPROVED','REJECTED'):
            booking = api(s,'PATCH',f"bookings/{booking['id']}/"+('approve' if status=='APPROVED' else 'reject'),token=actors['system']['token'])
        elif status=='CANCELLED': booking=api(s,'PATCH',f"bookings/{booking['id']}/cancel",token=actor['token'])
        elif status=='EXPIRED_PENDING':
            # Presentation-only historical request in this newly seeded demo database.
            # Service approval validation remains active; no trigger/constraint is disabled.
            identifier=str(uuid.UUID(booking['id']))
            sql(s,f"UPDATE facility_bookings SET start_time=now()-interval '2 hours',end_time=now()-interval '1 hour',created_at=now()-interval '2 days' WHERE id={quote(identifier)} AND status='PENDING';")
        saved.append({'id':booking['id'],'status':status,'purpose':spec['purpose']})
    runtime=path.parent
    logins=[{'role':a['role'],'name':a['firstName']+' '+a['lastName'],'email':a['email'],'password':a['password']} for a in actors.values()]
    private_json(runtime/'demo-logins.json',logins)
    text=['PRIVATE FICTIONAL CAMPUSCORE DEMO LOGINS',f"Login: http://localhost:{s['frontendPort']}/auth/login",'After login open /dashboard/bookings. Keep generated passwords local.','']
    text += [f"{a['role']} | {a['name']} | {a['email']} | {a['password']}" for a in logins]
    fd=os.open(runtime/'demo-logins.txt',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as output:output.write('\n'.join(text)+'\n')
    private_json(runtime/'demo-summary.json',{'kind':'T8B_DEMONSTRATION','users':len(actors),'faculties':len(faculties),'facilities':len(facilities),'bookings':saved,'zone':str(zone)})
    print(f'Demo ready: {len(actors)} fictional users, {len(facilities)} facilities, {len(saved)} bookings; passwords are private in {runtime / "demo-logins.txt"}')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--state',type=Path,required=True)
    args=parser.parse_args();seed(args.state,json.loads((ROOT/'backend/demo/facility-booking.json').read_text()))
