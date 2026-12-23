import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import seed_t8b_demo as demo


class DemoIsolationTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(prefix='campuscore-t8b-live-', dir='/tmp')
        self.addCleanup(self.folder.cleanup)
        self.runtime = Path(self.folder.name).resolve()
        data = self.runtime/'postgres-data'; data.mkdir()
        self.state = {'purpose':'T8B_DEMONSTRATION','runtime':str(self.runtime),'data':str(data),
                      'applicationDatabase':'campuscore_t8b_live_'+'a'*32+'_test'}
        (data/'t8b-disposable-live-database').write_text(self.state['applicationDatabase'])
        self.path=self.runtime/'state.json';self.save()

    def save(self):
        self.path.write_text(json.dumps(self.state));self.path.chmod(0o600)

    def test_automated_fixture_state_is_rejected_before_database_access(self):
        self.state.pop('purpose');self.save()
        with patch.object(demo,'sql') as sql:
            with self.assertRaisesRegex(ValueError,'T8B_DEMONSTRATION'):demo.seed(self.path,{})
            sql.assert_not_called()

    def test_shared_database_name_is_rejected(self):
        self.state['applicationDatabase']='campuscore_t8a_dev';self.save()
        with patch.object(demo,'sql') as sql:
            with self.assertRaisesRegex(ValueError,'database name'):demo.seed(self.path,{})
            sql.assert_not_called()

    def test_world_readable_state_is_rejected(self):
        self.path.chmod(0o644)
        with self.assertRaisesRegex(ValueError,'owner-only'):demo.validate_state(self.path)

    def test_actual_server_mismatch_cannot_seed(self):
        with patch.object(demo,'sql',return_value='/some/other/database'),patch.object(demo,'api') as api:
            with self.assertRaisesRegex(ValueError,'Actual PostgreSQL'):demo.seed(self.path,{})
            api.assert_not_called()

    def test_nonempty_demo_database_is_never_overwritten(self):
        with patch.object(demo,'sql',side_effect=[self.state['data'],'1']) as sql,patch.object(demo,'api') as api:
            with self.assertRaisesRegex(ValueError,'empty database'):demo.seed(self.path,{})
            self.assertEqual(sql.call_count,2);api.assert_not_called()


if __name__=='__main__':unittest.main()
