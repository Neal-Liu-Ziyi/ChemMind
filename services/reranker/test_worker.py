import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("reranker_worker", Path(__file__).with_name("worker.py"))
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class RequestTests(unittest.TestCase):
    def test_unique_bounded_candidates(self):
        request = {"query": "Which method?", "candidates": [{"id": "1", "text": "Evidence"}]}
        self.assertEqual(worker.validate_request(request), (request["query"], request["candidates"]))
        for bad in [dict(request, query=""), dict(request, candidates=[]),
                    dict(request, candidates=request["candidates"] * 2),
                    dict(request, candidates=[{"id": "1", "text": "x" * 16001}])]:
            with self.assertRaises(ValueError):
                worker.validate_request(bad)


if __name__ == "__main__":
    unittest.main()
