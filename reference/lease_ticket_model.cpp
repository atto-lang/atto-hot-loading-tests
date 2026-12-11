// HOST_ONLY bounded state exploration: affine lease tickets and physical drain.
// Two slots, three globally unique tickets, two code generations. No liveness claim.
#include <array>
#include <cstdint>
#include <iostream>
#include <queue>
#include <set>
#include <tuple>

constexpr int max_ticket = 3;
struct State {
    int generation = 1, live = 2, issued = 0;
    std::array<int, 2> ticket{}, code{}, cancelled{};
    bool operator<(const State& s) const {
        return std::tie(generation, live, issued, ticket, code, cancelled) <
               std::tie(s.generation, s.live, s.issued, s.ticket, s.code, s.cancelled);
    }
};
enum Op { Acquire, Cancel, Drain, Move, Publish, Retire };
enum Fault { Correct, StaleDrain, CancelDrops, MoveRebinds, ReuseTicket, RetirePinned, StaleCancel };
struct Action { Op op; int slot, arg; };
bool holds(const State& s, int g) {
    for (int i = 0; i < 2; ++i) if (s.ticket[i] && s.code[i] == g) return true;
    return false;
}
void clear(State& s, int i) { s.ticket[i] = s.code[i] = s.cancelled[i] = 0; }
bool step(State& s, Action a, Fault f) {
    int i = a.slot, j = a.arg;
    switch (a.op) {
    case Acquire:
        if (s.ticket[i] || (s.issued == max_ticket && f != ReuseTicket)) return false;
        s.issued = s.issued == max_ticket ? 1 : s.issued + 1;
        s.ticket[i] = s.issued; s.code[i] = s.generation; return true;
    case Cancel:
        if (!s.ticket[i] || (s.ticket[i] != j && f != StaleCancel) || s.cancelled[i]) return false;
        if (f == CancelDrops) clear(s, i); else s.cancelled[i] = 1;
        return true;
    case Drain:
        if (!s.ticket[i] || (s.ticket[i] != j && f != StaleDrain)) return false;
        clear(s, i); return true;
    case Move:
        if (i == j || !s.ticket[i] || s.ticket[j]) return false;
        s.ticket[j] = s.ticket[i]; s.code[j] = f == MoveRebinds ? s.generation : s.code[i];
        s.cancelled[j] = s.cancelled[i]; clear(s, i); return true;
    case Publish:
        if (s.generation != 1) return false;
        s.generation = 2; s.live |= 4; return true;
    case Retire:
        if (j == s.generation || !(s.live & (1 << j)) || (holds(s, j) && f != RetirePinned)) return false;
        s.live &= ~(1 << j); return true;
    }
    return false;
}
bool equal(const State& a, const State& b) { return !(a < b) && !(b < a); }
bool verify(const State& a, const State& b, Action x, bool accepted) {
    int i = x.slot, j = x.arg;
    // Independently compute admission and exact expected post-state for each operation.
    State expected = a;
    bool allowed = false;
    switch (x.op) {
    case Acquire:
        allowed = a.ticket[i] == 0 && a.issued < max_ticket;
        if (allowed) { expected.ticket[i] = ++expected.issued; expected.code[i] = a.generation; }
        break;
    case Cancel:
        allowed = a.ticket[i] == j && j > 0 && a.cancelled[i] == 0;
        if (allowed) expected.cancelled[i] = 1;
        break;
    case Drain:
        allowed = a.ticket[i] == j && j > 0;
        if (allowed) clear(expected, i);
        break;
    case Move:
        allowed = i != j && a.ticket[i] != 0 && a.ticket[j] == 0;
        if (allowed) { expected.ticket[j] = a.ticket[i]; expected.code[j] = a.code[i];
            expected.cancelled[j] = a.cancelled[i]; clear(expected, i); }
        break;
    case Publish:
        allowed = a.generation == 1;
        if (allowed) { ++expected.generation; expected.live |= 1 << expected.generation; }
        break;
    case Retire:
        allowed = j != a.generation && (a.live & (1 << j)) && !holds(a, j);
        if (allowed) expected.live &= ~(1 << j);
        break;
    }
    if (accepted != allowed || !equal(b, expected)) return false;
    if (b.issued < a.issued || b.issued > max_ticket || !(b.live & (1 << b.generation))) return false;
    if (b.ticket[0] && b.ticket[0] == b.ticket[1]) return false;
    for (int k = 0; k < 2; ++k) {
        if (b.ticket[k] && (!(b.live & (1 << b.code[k])) || b.ticket[k] > b.issued)) return false;
        if (!b.ticket[k] && (b.code[k] || b.cancelled[k])) return false;
    }
    return true;
}
bool explore(Fault f) {
    std::set<State> seen{State{}}; std::queue<State> todo; todo.push(State{});
    std::uint64_t edges = 0, accepted = 0;
    while (!todo.empty()) {
        State s = todo.front(); todo.pop();
        auto check = [&](Action a) {
            State n = s; bool ok = step(n, a, f); ++edges; accepted += ok;
            if (!verify(s, n, a, ok)) return false;
            if (seen.insert(n).second) todo.push(n);
            return true;
        };
        for (int i = 0; i < 2; ++i) {
            if (!check({Acquire, i, 0}) || !check({Move, i, 1-i})) return false;
            for (int t = 1; t <= max_ticket; ++t)
                if (!check({Cancel, i, t}) || !check({Drain, i, t})) return false;
        }
        if (!check({Publish, 0, 0}) || !check({Retire, 0, 1}) || !check({Retire, 0, 2})) return false;
    }
    if (f == Correct) std::cout << "states=" << seen.size() << " edges=" << edges << " accepted=" << accepted << '\n';
    return true;
}
int main() {
    if (!explore(Correct)) return 1;
    for (Fault f : {StaleDrain, CancelDrops, MoveRebinds, ReuseTicket, RetirePinned, StaleCancel})
        if (explore(f)) return 2;
    std::cout << "6/6 ticket mutants rejected\nLEASE_TICKET_MODEL_PASS\n";
}
