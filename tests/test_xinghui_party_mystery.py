import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "stories" / "xinghui-xuegong" / "script.json"


class TestXinghuiPartyMystery(unittest.TestCase):
    def setUp(self):
        self.story = json.loads(SCRIPT.read_text(encoding="utf-8"))

    def test_keeps_murder_mystery_rules(self):
        self.assertEqual(len(self.story["characters"]), 15)
        self.assertEqual(sum(c["is_murderer"] for c in self.story["characters"]), 1)
        self.assertNotIn("night", self.story)
        self.assertTrue(self.story["rules"]["discussion_after_search"])
        self.assertTrue(self.story["rules"]["vote_requires_method_and_motive"])
        self.assertEqual(self.story["rules"]["search_rounds"], 3)

    def test_clues_are_round_gated_and_evidence_driven(self):
        rounds = {clue["round_available"] for clue in self.story["clues"]}
        self.assertEqual(rounds, {1, 2, 3})
        self.assertGreaterEqual(len(self.story["truth"]["key_evidence_chain"]), 6)
        self.assertTrue(all("faction" not in c and "night_role" not in c
                            for c in self.story["characters"]))


if __name__ == "__main__":
    unittest.main()
