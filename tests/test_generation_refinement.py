"""Differential checks of the existing inbox reference; HOST_MODEL only."""
import itertools
import unittest

from reference.generation_inbox import GenerationInbox


# Seven operations, including an absolute generation 1 send after reload.
EVENTS = ("send0", "send1", "send2", "old0", "receive", "reload", "close")


def expected_history(history, capacity):
    # Use append-only accepted-message history within each generation and a
    # delivery cursor, rather than the implementation's deque and seen set.
    generation, closed, cursor = 1, False, 0
    accepted = []
    observations = []
    for index, event in enumerate(history):
        if event.startswith("send") or event == "old0":
            target = 1 if event == "old0" else generation
            ticket = int(event[-1])
            if closed:
                result = "closed"
            elif target != generation:
                result = "stale"
            elif any(t == ticket for t, _ in accepted):
                result = "replay"
            elif len(accepted) - cursor >= capacity or len(accepted) >= 4 * capacity:
                result = "full"
            else:
                accepted.append((ticket, index))
                result = "accepted"
        elif event == "receive":
            if cursor == len(accepted):
                result = (False, None)
            else:
                result = (True, accepted[cursor])
                cursor += 1
        elif event == "reload":
            if closed:
                result = "closed_reload"
            else:
                result = len(accepted) - cursor
                accepted, cursor = [], 0
                generation += 1
        elif event == "close":
            closed = True
            accepted, cursor = [], 0
            result = None
        else:
            raise AssertionError(event)
        observations.append((generation, result))
    return observations


def observed_history(history, capacity):
    inbox = GenerationInbox(capacity)
    observations = []
    for index, event in enumerate(history):
        if event.startswith("send") or event == "old0":
            target = 1 if event == "old0" else inbox.generation
            result = inbox.send(target, int(event[-1]), index).value
        elif event == "receive":
            result = inbox.receive()
        elif event == "reload":
            try:
                result = inbox.reload()
            except RuntimeError:
                result = "closed_reload"
        elif event == "close":
            result = inbox.close()
        else:
            raise AssertionError(event)
        observations.append((inbox.generation, result))
    return observations


class GenerationRefinementTest(unittest.TestCase):
    def test_exhaustive_histories(self):
        histories = comparisons = 0
        for capacity in (1, 2):
            for length in range(6):
                for history in itertools.product(EVENTS, repeat=length):
                    self.assertEqual(observed_history(history, capacity),
                                     expected_history(history, capacity),
                                     (capacity, history))
                    histories += 1
                    comparisons += length
        self.assertEqual(histories, 39216)
        self.assertEqual(comparisons, 189546)

    def test_ticket_budget_resets_only_after_reload(self):
        for capacity in (1, 2, 3):
            inbox = GenerationInbox(capacity)
            for ticket in range(4 * capacity):
                self.assertEqual(inbox.send(1, ticket, ticket).value, "accepted")
                self.assertEqual(inbox.receive(), (True, (ticket, ticket)))
            self.assertEqual(inbox.send(1, 0, None).value, "replay")
            self.assertEqual(inbox.send(1, 4 * capacity, None).value, "full")
            self.assertEqual(inbox.reload(), 0)
            self.assertEqual(inbox.send(1, 0, None).value, "stale")
            self.assertEqual(inbox.send(2, 0, None).value, "accepted")

    def test_controls_distinguish_stale_replay_and_close(self):
        for history, result in ((('send0', 'receive', 'send0'), 'replay'),
                                (('reload', 'old0'), 'stale'),
                                (('close', 'reload'), 'closed_reload')):
            self.assertEqual(expected_history(history, 1)[-1][1], result)
            self.assertEqual(observed_history(history, 1)[-1][1], result)


if __name__ == "__main__":
    unittest.main()
