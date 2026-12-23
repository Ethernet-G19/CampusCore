#!/usr/bin/env python3
"""Real T8B integration controls. All databases belong to a new private cluster.

Run prepare, regressions, build, start and browser from a verification checkout. Nothing
connects to an existing cluster. Credentials and process state stay in a mode-0700
temporary directory. stop targets only the processes recorded for this run.
"""
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import socketserver
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[2]

def write_private(path, value):
    path.write_text(json.dumps(value, indent=2))
    path.chmod(0o600)

def base_env():
    return {k: os.environ[k] for k in ('PATH', 'HOME', 'JAVA_HOME', 'TMPDIR', 'LANG') if k in os.environ}

def port(preferred=0):
    with socket.socket() as sock:
        try: sock.bind(('127.0.0.1', preferred))
        except OSError: sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]

def load(path):
    state = json.loads(path.read_text())
    runtime = path.parent.resolve()
    if runtime.parent != Path('/tmp').resolve() or not runtime.name.startswith('campuscore-t8b-live-'):
        raise ValueError('Only a private T8B runtime directory is accepted')
    if Path(state['data']).resolve() != runtime / 'postgres-data':
        raise ValueError('Unexpected PostgreSQL data directory')
    if Path(state['runtime']).resolve() != runtime:
        raise ValueError('Unexpected private runtime directory')
    if not re.fullmatch(r'campuscore_t8b_live_[a-f0-9]{32}_test', state['applicationDatabase']):
        raise ValueError('Unexpected application database name')
    if (runtime/'postgres-data'/'t8b-disposable-live-database').read_text() != state['applicationDatabase']:
        raise ValueError('Private application database marker does not match')
    return state

def sql(state, statement, database='postgres', role='t8b_bootstrap', password=None, allow_failure=False):
    env = base_env(); env['PGPASSWORD'] = password or state['dbPassword']
    result = subprocess.run([str(Path(state['pgBin'])/'psql'), '-X', '-w', '-h', '127.0.0.1', '-p', str(state['pgPort']),
        '-U', role, '-d', database, '-At', '-v', 'ON_ERROR_STOP=1'], input=statement, text=True,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, timeout=20)
    if result.returncode and not allow_failure: raise RuntimeError('Private test SQL failed: ' + result.stderr)
    return result

def new_db(state, kind='', owner='t8b_bootstrap'):
    assert owner in ('t8b_bootstrap', 't8b_migrator')
    assert re.fullmatch('[a-z_]*', kind)
    name = 'campuscore_t8b_' + kind + uuid.uuid4().hex + '_test'
    sql(state, f'CREATE DATABASE {name} OWNER {owner};')
    return name

def verify_cluster(state):
    if Path(sql(state, 'SHOW data_directory;').stdout.strip()).resolve() != Path(state['data']).resolve():
        raise ValueError('Actual PostgreSQL server is not this private T8B cluster')

def prepare(args):
    runtime = Path(tempfile.mkdtemp(prefix='campuscore-t8b-live-', dir='/tmp')).resolve()
    data = runtime/'postgres-data'; pgbin = args.pg_bin.resolve()
    password = secrets.token_urlsafe(32); pwfile = runtime/'init-password'
    pwfile.write_text(password); pwfile.chmod(0o600)
    pgport = port()
    subprocess.run([str(pgbin/'initdb'), '-D', str(data), '-U', 't8b_bootstrap', '--auth-local=trust',
        '--auth-host=scram-sha-256', '--pwfile', str(pwfile), '--no-locale', '--encoding=UTF8'], check=True, stdout=subprocess.DEVNULL)
    pwfile.unlink()
    subprocess.run([str(pgbin/'pg_ctl'), '-D', str(data), '-l', str(runtime/'postgres.log'), '-o',
        f'-h 127.0.0.1 -p {pgport} -k {runtime}', '-w', 'start'], check=True)
    state = {'runtime':str(runtime), 'codeRoot':str(ROOT), 'data':str(data), 'pgBin':str(pgbin), 'pgPort':pgport, 'dbPassword':password,
        'migratorPassword':secrets.token_urlsafe(32), 'appPassword':secrets.token_urlsafe(32),
        'jwtKey':secrets.token_urlsafe(48), 'backendPort':port(8188), 'frontendPort':port(3108), 'smtpPort':port(), 'pids':{}}
    # JJWT and jose both consume the same standard Base64 key.
    import base64
    state['jwtKey'] = base64.b64encode(secrets.token_bytes(64)).decode()
    sql(state, f"CREATE ROLE t8b_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{state['migratorPassword']}';\n"
               f"CREATE ROLE t8b_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{state['appPassword']}';")
    permissions = new_db(state, 'permissions_', 't8b_migrator')
    denied = sql(state, 'CREATE EXTENSION btree_gist;', permissions, 't8b_app', state['appPassword'], allow_failure=True)
    if denied.returncode == 0: raise RuntimeError('Unprivileged role unexpectedly installed the extension')
    sql(state, 'CREATE EXTENSION btree_gist;', permissions, 't8b_migrator', state['migratorPassword'])
    state['extensionChecks'] = {'nonSuperuserDatabaseOwnerInstalled':True, 'unprivilegedRoleDenied':True,
        'postgresVersion':sql(state, 'SHOW server_version;').stdout.strip()}
    state['applicationDatabase'] = new_db(state, 'live_', 't8b_migrator')
    (data/'t8b-disposable-live-database').write_text(state['applicationDatabase'])
    write_private(runtime/'state.json', state)
    print('PRIVATE_STATE=' + str(runtime/'state.json'), flush=True)
    print('Created only new private databases. btree_gist: non-superuser owner succeeded; unprivileged role denied.', flush=True)

def regressions(path, state, selector):
    runtime = path.parent; db = new_db(state); iam = new_db(state, 'iam_'); notice = new_db(state, 'notice_')
    ledger = new_db(state, 'ledger_')
    (Path(state['data'])/'t8b-disposable-database').write_text(db)
    url = lambda name: f"jdbc:postgresql://127.0.0.1:{state['pgPort']}/{name}"
    env = base_env(); env.update({'T8B_POSTGRES_TESTS':'true', 'T8B_TEST_DB_URL':url(db), 'T8B_TEST_DB_USERNAME':'t8b_bootstrap',
        'T8B_TEST_DB_PASSWORD':state['dbPassword'], 'T8B_TEST_PGDATA':state['data'], 'IAM_INTEGRATION_TESTS':'true',
        'IAM_TEST_DB_URL':url(iam), 'IAM_TEST_DB_USER':'t8b_bootstrap', 'IAM_TEST_DB_PASSWORD':state['dbPassword'],
        'NOTICEBOARD_POSTGRES_TESTS':'true', 'NOTICEBOARD_TEST_DB_URL':url(notice), 'NOTICEBOARD_TEST_DB_USERNAME':'t8b_bootstrap',
        'NOTICEBOARD_TEST_DB_PASSWORD':state['dbPassword'],
        'LEDGER_POSTGRES_TESTS':'true', 'LEDGER_TEST_DB_URL':url(ledger), 'LEDGER_TEST_DB_USERNAME':'t8b_bootstrap',
        'LEDGER_TEST_DB_PASSWORD':state['dbPassword']})
    browser = os.environ.get('PLAYWRIGHT_EXECUTABLE_PATH')
    module = os.environ.get('PLAYWRIGHT_MODULE')
    if browser and module:
        fixture = runtime/('iam-fixture-' + uuid.uuid4().hex + '.json')
        fixture.touch(mode=0o600, exist_ok=False)
        env.update({'IAM_NEXT_INTEGRATION':'true', 'IAM_TEST_FIXTURE_PATH':str(fixture), 'IAM_BROWSER_TESTS':'true',
            'IAM_PLAYWRIGHT_MODULE':module, 'IAM_BROWSER_EXECUTABLE':browser})
    logfile = runtime/('regressions-' + uuid.uuid4().hex[:8] + '.log')
    with logfile.open('w') as output:
        command = ['mvn', '-B', '-ntp'] + ([f'-Dtest={selector}', 'test'] if selector else ['package'])
        result = subprocess.run(command, cwd=ROOT/'backend', env=env, stdout=output, stderr=subprocess.STDOUT)
    for line in logfile.read_text().splitlines():
        if 'Tests run:' in line or 'BUILD SUCCESS' in line or 'BUILD FAILURE' in line:
            print(line)
    state['regressionLog'] = str(logfile); write_private(path,state)
    print('Regression log:', logfile)
    return result.returncode

class MailHandler(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b'220 localhost T8B private SMTP\r\n'); body=[]; data=False
        for raw in self.rfile:
            line=raw.rstrip(b'\r\n')
            if data:
                if line==b'.':
                    file=self.server.inbox/(uuid.uuid4().hex+'.eml');file.write_bytes(b'\r\n'.join(body));file.chmod(0o600)
                    body=[];data=False;self.wfile.write(b'250 Accepted\r\n')
                else: body.append(line)
            elif line.upper()==b'DATA': data=True;self.wfile.write(b'354 Send message\r\n')
            elif line.upper()==b'QUIT': self.wfile.write(b'221 Bye\r\n');break
            else: self.wfile.write(b'250 OK\r\n')

def start_child(state, name, command, cwd, env):
    runtime=Path(state['runtime']); log=(runtime/(name+'.log')).open('a')
    child=subprocess.Popen(command,cwd=cwd,env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
    state['pids'][name]=child.pid;log.close();return child

def ready(url, expected):
    for _ in range(150):
        try:
            response=urllib.request.urlopen(url,timeout=1)
            if response.status==expected:return
        except urllib.error.HTTPError as ex:
            if ex.code==expected:return
        except (OSError,urllib.error.URLError):pass
        time.sleep(.2)
    raise RuntimeError('Private application did not become ready at '+url)

def start(path,state):
    if any(subprocess.run(['ps','-p',str(pid),'-o','command='],capture_output=True,text=True).stdout.strip()
           for pid in state.get('pids',{}).values()):
        raise ValueError('Recorded application processes are still running; do not start duplicates')
    state['codeRoot']=str(ROOT)
    runtime=path.parent;(runtime/'mail').mkdir(exist_ok=True)
    start_child(state,'smtp',[sys.executable,str(Path(__file__).resolve()),'smtp','--state',str(path)],ROOT,base_env())
    env=base_env();env.update({'DB_URL':f"jdbc:postgresql://127.0.0.1:{state['pgPort']}/{state['applicationDatabase']}",
        'DB_USERNAME':'t8b_migrator','DB_PASSWORD':state['migratorPassword'],'JWT_SECRET_KEY':state['jwtKey'],
        'MAIL_HOST':'127.0.0.1','MAIL_PORT':str(state['smtpPort']),'MAIL_USERNAME':'local@t8b.test','MAIL_PASSWORD':'',
        'MAIL_SMTP_AUTH':'false','MAIL_STARTTLS_ENABLE':'false','MAIL_STARTTLS_REQUIRED':'false',
        'MAGIC_LINK_BASE_URL':f"http://localhost:{state['frontendPort']}", 'LOGGING_LEVEL_ORG_SPRINGFRAMEWORK':'WARN',
        'LOGGING_LEVEL_ORG_HIBERNATE':'WARN', 'STORAGE_DIRECTORY':str(runtime/'receipts')})
    start_child(state,'backend',['java','-jar',str(ROOT/'backend/target/backend-0.0.1-SNAPSHOT.jar'),
        '--server.address=127.0.0.1',f"--server.port={state['backendPort']}",'--spring.flyway.clean-disabled=true',
        '--spring.flyway.baseline-on-migrate=false','--spring.jpa.hibernate.ddl-auto=validate'],ROOT/'backend',env)
    write_private(path,state);ready(f"http://127.0.0.1:{state['backendPort']}/api/v1/facilities",401)
    env=base_env();env.update({'JWT_SECRET':state['jwtKey'],'BACKEND_URL':f"http://127.0.0.1:{state['backendPort']}",
        'BACKEND_API_URL':f"http://127.0.0.1:{state['backendPort']}",'NEXT_TELEMETRY_DISABLED':'1'})
    start_child(state,'frontend',['node',str(ROOT/'frontend/node_modules/next/dist/bin/next'),'start','-H','127.0.0.1',
        '-p',str(state['frontendPort'])],ROOT/'frontend',env)
    write_private(path,state);ready(f"http://localhost:{state['frontendPort']}/auth/login",200)
    print(f"Running actual Next.js at http://localhost:{state['frontendPort']}; Spring at loopback port {state['backendPort']}.")

def browser_test(action, path, state):
    env = base_env()
    for name in ('PLAYWRIGHT_MODULE', 'PLAYWRIGHT_EXECUTABLE_PATH'):
        if name in os.environ:
            env[name] = os.environ[name]
    env['T8B_LIVE_STATE_PATH'] = str(path)
    scripts = {
        'browser': ['tests/booking-live.integration.mjs'],
        'cross-browser': ['tests/cross-module-live.integration.mjs'],
        'notice-browser': ['tests/notice-live.integration.mjs'],
        'workspace-browser': ['--test', 'tests/workspace-live.integration.mjs'],
    }
    if action == 'notice-browser':
        env.update({'NOTICEBOARD_LIVE_TESTS':'true', 'NOTICEBOARD_PG_PORT':str(state['pgPort']),
            'NOTICEBOARD_PG_BIN':state['pgBin'], 'NOTICEBOARD_PG_USER':'t8b_bootstrap',
            'NOTICEBOARD_PG_PASSWORD':state['dbPassword'],
            'NOTICEBOARD_LIVE_DB':'campuscore_noticeboard_live_' + uuid.uuid4().hex[:8] + '_test'})
    elif action == 'workspace-browser':
        env.update({'T8A_LIVE_TESTS':'true', 'T8A_PG_PORT':str(state['pgPort']), 'T8A_PG_BIN':state['pgBin'],
            'T8A_PG_USER':'t8b_bootstrap', 'T8A_PG_PASSWORD':state['dbPassword'],
            'T8A_ARTIFACTS':str(path.parent/'workspace-evidence')})
    return subprocess.call(['node', *scripts[action]], cwd=ROOT/'frontend', env=env)


def stop(state):
    for name in ('frontend','backend','smtp'):
        pid=state.get('pids',{}).get(name)
        if pid:
            command=subprocess.run(['ps','-p',str(pid),'-o','command='],capture_output=True,text=True).stdout
            # Never signal a reused PID belonging to another application.
            code_root=Path(state.get('codeRoot',str(ROOT)))
            expected=str(code_root) if name!='smtp' else str(code_root/'backend/scripts/verify_t8b_fullstack.py')
            verified = expected in command
            if name == 'frontend' and command.strip().startswith('next-server '):
                # Next replaces its argv after launch. Check the process working directory as well.
                from shutil import which
                if which('lsof'):
                    cwd = subprocess.run(['lsof','-a','-p',str(pid),'-d','cwd','-Fn'],
                                         capture_output=True,text=True).stdout.splitlines()
                    verified = ('n'+str(code_root/'frontend')) in cwd
            if verified:
                try: os.kill(pid,signal.SIGTERM)
                except ProcessLookupError: pass
    subprocess.run([str(Path(state['pgBin'])/'pg_ctl'),'-D',state['data'],'-m','fast','-w','stop'],check=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    browser_actions = ('browser', 'cross-browser', 'notice-browser', 'workspace-browser')
    parser.add_argument('action',choices=('prepare','regressions','build','start','smtp','stop', *browser_actions))
    parser.add_argument('--pg-bin',type=Path,default=Path('/Applications/Postgres.app/Contents/Versions/18/bin'))
    parser.add_argument('--state',type=Path);parser.add_argument('--test')
    args=parser.parse_args()
    if args.action=='prepare':prepare(args);return 0
    if args.state is None:parser.error('--state is required')
    state=load(args.state)
    if args.action in ('regressions','start','stop', *browser_actions):verify_cluster(state)
    if args.action=='regressions':return regressions(args.state,state,args.test)
    if args.action=='build':
        env=base_env();env.update({'NEXT_PUBLIC_API_URL':'/api/v1',
            'BACKEND_API_URL':f"http://127.0.0.1:{state['backendPort']}",'NEXT_TELEMETRY_DISABLED':'1'})
        return subprocess.call(['npm','run','build'],cwd=ROOT/'frontend',env=env)
    if args.action=='start':start(args.state,state)
    elif args.action=='stop':stop(state)
    elif args.action=='smtp':
        socketserver.ThreadingTCPServer.allow_reuse_address=True
        with socketserver.ThreadingTCPServer(('127.0.0.1',state['smtpPort']),MailHandler) as server:
            server.inbox=args.state.parent/'mail';server.serve_forever()
    elif args.action in browser_actions:
        return browser_test(args.action, args.state, state)
    return 0

if __name__=='__main__':raise SystemExit(main())
