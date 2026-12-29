#!/usr/bin/env python3
"""Verify a seeded V7-to-V8 upgrade using only a prepared private T8B cluster."""
import argparse
from pathlib import Path
import subprocess
from xml.etree import ElementTree

from verify_t8b_fullstack import ROOT, base_env, load, new_db, sql, verify_cluster


SEED = """
BEGIN;
INSERT INTO faculties VALUES (gen_random_uuid(), 'Upgrade faculty');
INSERT INTO degrees(id,name,faculty_id) SELECT gen_random_uuid(),'Degree',id FROM faculties;
INSERT INTO batches(id,name,year,degree_id) SELECT gen_random_uuid(),'Batch','2026',id FROM degrees;
INSERT INTO users(email,first_name,last_name,role,faculty_id,degree_id,batch_id)
    SELECT 'upgrade@test.invalid','Upgrade','User','FACULTY_ADMIN',f.id,d.id,b.id FROM faculties f,degrees d,batches b;
INSERT INTO notices(title,content,category,audience,author_id)
    SELECT 'Title','Content','ACADEMIC','GENERAL',id FROM users;
INSERT INTO polls(notice_id,question,closes_at) SELECT id,'Question?',now()+interval '1 day' FROM notices;
INSERT INTO poll_options(poll_id,option_text,position) SELECT id,'Option',0 FROM polls;
INSERT INTO poll_votes(poll_id,option_id,user_id) SELECT o.poll_id,o.id,u.id FROM poll_options o,users u;
INSERT INTO ledger_entries(id,scope,faculty_id,type,amount,category,description,transaction_date,created_by,created_at)
    SELECT gen_random_uuid(),'FACULTY',faculty_id,'INCOME',20.14,'Test','Upgrade',current_date,id,now() FROM users;
COMMIT;
"""

FLYWAY = """
import org.flywaydb.core.Flyway;

public class T8bUpgrade {
    public static void main(String[] args) {
        Flyway.configure()
            .dataSource(System.getenv("UPGRADE_URL"), "t8b_migrator", System.getenv("UPGRADE_PASSWORD"))
            .locations("filesystem:src/main/resources/db/migration")
            .target(args[0])
            .load()
            .migrate();
    }
}
"""

TABLES = ('faculties', 'degrees', 'batches', 'users', 'notices', 'polls',
          'poll_options', 'poll_votes', 'ledger_entries')
HISTORY = """SELECT string_agg(CASE WHEN success THEN version ELSE 'FAILED' END, ',' ORDER BY installed_rank)
    FROM flyway_schema_history"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state', type=Path, required=True)
    state = load(parser.parse_args().state)
    verify_cluster(state)
    backend = ROOT/'backend'
    report = next((backend/'target/surefire-reports').glob('TEST-*.xml'), None)
    if report is None:
        parser.error('Run the Maven regression suite first to resolve the Flyway test classpath')
    classpath = ElementTree.parse(report).find(".//property[@name='java.class.path']").get('value')
    database = new_db(state, 'upgrade_', 't8b_migrator')
    source = Path(state['runtime'])/'T8bUpgrade.java'
    source.write_text(FLYWAY)
    env = base_env()
    env.update(UPGRADE_URL=f"jdbc:postgresql://127.0.0.1:{state['pgPort']}/{database}",
               UPGRADE_PASSWORD=state['migratorPassword'])

    def query(statement):
        return sql(state, statement, database, 't8b_migrator', state['migratorPassword']).stdout.strip()

    def migrate(version):
        subprocess.run(['java', '-cp', classpath, str(source), version], cwd=backend, env=env, check=True)

    def snapshot():
        return {table: query(f'SELECT row_to_json(t)::text FROM {table} t ORDER BY id') for table in TABLES}

    migrate('7')
    if query(HISTORY) != '1,2,3,4,5,6,6.5,7':
        raise RuntimeError('Unexpected V7 migration history')
    query(SEED)
    before = snapshot()
    if not all(before.values()):
        raise RuntimeError('Missing seed fixture rows')
    migrate('8')
    if snapshot() != before:
        raise RuntimeError('Existing data changed during V8 migration')
    if query(HISTORY) != '1,2,3,4,5,6,6.5,7,8':
        raise RuntimeError('Unexpected V8 migration history')
    if query("SELECT count(*) FROM pg_constraint WHERE conname='ex_facility_bookings_approved_overlap' "
             "AND contype='x' AND convalidated") != '1':
        raise RuntimeError('Booking exclusion constraint missing or unvalidated')
    print('PASS seeded V7 to V8: all nine tables unchanged, exact successful history and validated exclusion constraint')
    migrate('9')
    before_onboarding = snapshot()
    migrate('10')
    migrate('11')
    if snapshot() != before_onboarding:
        raise RuntimeError('Existing seeded records changed during V9 to V11 upgrade')
    if query(HISTORY) != '1,2,3,4,5,6,6.5,7,8,9,10,11':
        raise RuntimeError('Unexpected V11 migration history')
    print('PASS seeded V9 to V10 to V11: existing records preserved and exact successful history')



if __name__ == '__main__':
    main()
