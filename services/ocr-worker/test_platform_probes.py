import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('ocr_worker',Path(__file__).with_name('worker.py'))
worker=importlib.util.module_from_spec(spec);spec.loader.exec_module(worker)

class PlatformProbeTest(unittest.TestCase):
    def test_linux_libc_probe_uses_confstr_without_a_shell(self):
        with patch.object(worker.sys,'platform','linux'), patch.object(worker.os,'confstr',return_value='glibc 2.39',create=True), worker.suppress_paddle_avx_shell_probe():
            self.assertEqual(subprocess.Popen("ldd --version | awk '/ldd/{print $NF}'",shell=True).communicate(),(b'2.39',b''))
            with self.assertRaises(PermissionError):
                subprocess.Popen('ldd --version; cat /etc/passwd',shell=True)
            with self.assertRaises(PermissionError):
                subprocess.Popen(['ldd','--version'])

    def test_context_restores_subprocess_and_rejects_unexpected_commands(self):
        original=subprocess.Popen
        with worker.suppress_paddle_avx_shell_probe():
            with self.assertRaises(PermissionError):
                subprocess.Popen('curl https://example.com',shell=True)
        self.assertIs(subprocess.Popen,original)

if __name__=='__main__': unittest.main()
