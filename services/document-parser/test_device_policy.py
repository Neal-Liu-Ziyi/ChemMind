import unittest
from types import SimpleNamespace
from device_policy import choose_device, device_candidates, gpu_failure_reason

class Tensor:
    def __matmul__(self, other):
        return self

class DeviceTests(unittest.TestCase):
    def fake(self, cuda=False, mps=False, fail=()):
        def ones(shape, device):
            if device in fail:
                raise RuntimeError(device + ' out of memory')
            return Tensor()
        return SimpleNamespace(cuda=SimpleNamespace(is_available=lambda:cuda,synchronize=lambda:None),backends=SimpleNamespace(mps=SimpleNamespace(is_available=lambda:mps)),mps=SimpleNamespace(synchronize=lambda:None),ones=ones)
    def test_order(self):
        self.assertEqual(device_candidates(True,True),['cuda','mps','cpu'])
        self.assertEqual(choose_device(self.fake(cuda=True,mps=True))[0],'cuda')
        self.assertEqual(choose_device(self.fake(mps=True))[0],'mps')
        self.assertEqual(choose_device(self.fake())[0],'cpu')
    def test_probes_fail_without_stopping_cpu(self):
        device,attempts=choose_device(self.fake(cuda=True,mps=True,fail=['cuda','mps']))
        self.assertEqual(device,'cpu');self.assertEqual(len(attempts),2)
    def test_fallback_is_only_for_gpu_failures(self):
        self.assertEqual(gpu_failure_reason('MPS backend does not support this operator'),'gpu-operation-unsupported')
        self.assertEqual(gpu_failure_reason('CUDA out of memory'),'gpu-memory-exhausted')
        self.assertIsNone(gpu_failure_reason('PDF file is corrupt'))
        self.assertIsNone(gpu_failure_reason('Models are missing from the offline cache'))

if __name__=='__main__':
    unittest.main()
