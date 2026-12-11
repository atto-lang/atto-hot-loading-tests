// Portable bounded host model; not a backend implementation or a guest proof.
// Build: c++ -std=c++17 -O2 -Wall -Wextra -Werror code_image_model.cpp -o model
#include <array>
#include <cstdint>
#include <iostream>
#include <queue>
#include <set>
#include <tuple>

constexpr int limit = 3;
// Lease slots: active turn, suspended continuation, callback, nested host call.
struct State {
    int epoch = 1, live = 2;
    std::array<int, 4> lease{};
    std::array<int, 2> candidate{}; // captured base epoch; 0 = no staged image
    bool operator<(const State& o) const {
        return std::tie(epoch, live, lease, candidate) <
               std::tie(o.epoch, o.live, o.lease, o.candidate);
    }
};
enum Op { Stage, Publish, Abort, Pin, Release, Transfer, Retire };
struct Action { Op op; int a, b; };
enum Mutant { None, NoAuth, NoMode, NoStale, NoPin, NoLimit, BadTransfer };
bool has(const State& s, int e) { return (s.live & (1 << e)) != 0; }
bool pinned(const State& s, int e) {
    for (int p : s.lease) if (p == e) return true;
    return false;
}
bool step(State& s, Action x, bool hybrid, Mutant m) {
    switch (x.op) {
    case Stage: // b: authenticated(1), compatible(2), JIT(4)
        if (s.candidate[x.a] || (!(x.b & 1) && m != NoAuth) || !(x.b & 2) ||
            ((x.b & 4) && !hybrid && m != NoMode)) return false;
        s.candidate[x.a] = s.epoch; return true;
    case Publish:
        if (!s.candidate[x.a] || (s.candidate[x.a] != s.epoch && m != NoStale) ||
            (s.epoch == limit && m != NoLimit)) return false;
        s.epoch = s.epoch == limit ? 1 : s.epoch + 1;
        s.live |= 1 << s.epoch; s.candidate[x.a] = 0; return true;
    case Abort:
        if (!s.candidate[x.a]) return false;
        s.candidate[x.a] = 0; return true;
    case Pin:
        if (s.lease[x.a]) return false;
        s.lease[x.a] = s.epoch; return true;
    case Release:
        if (!s.lease[x.a] || s.lease[x.a] != x.b) return false;
        s.lease[x.a] = 0; return true;
    case Transfer:
        if (x.a == x.b || !s.lease[x.a] || s.lease[x.b]) return false;
        s.lease[x.b] = m == BadTransfer ? s.epoch : s.lease[x.a];
        s.lease[x.a] = 0; return true;
    case Retire:
        if (x.a == s.epoch || !has(s, x.a) || (pinned(s, x.a) && m != NoPin)) return false;
        s.live &= ~(1 << x.a); return true;
    }
    return false;
}
// Independent postconditions: rejected operations are atomic; publication is
// fresh and based on current epoch; all leases reference live code; transfer
// preserves generation; sealed mode never stages JIT. No liveness claim.
bool valid(const State& before, const State& after, Action x, bool ok, bool hybrid) {
    if (!ok) return !(before < after) && !(after < before);
    if (after.epoch < before.epoch || after.epoch > limit || !has(after, after.epoch)) return false;
    for (int p : after.lease) if (p && !has(after, p)) return false;
    if (x.op == Stage && (!(x.b & 1) || !(x.b & 2) || ((x.b & 4) && !hybrid))) return false;
    if (x.op == Publish && (before.candidate[x.a] != before.epoch ||
        after.epoch != before.epoch + 1 || before.lease != after.lease)) return false;
    if (x.op != Publish && before.epoch != after.epoch) return false;
    if (x.op == Transfer && after.lease[x.b] != before.lease[x.a]) return false;
    if (x.op == Retire && (pinned(before, x.a) || x.a == before.epoch)) return false;
    return true;
}
struct Result { bool safe; std::uint64_t states, edges, accepted; };
Result explore(bool hybrid, Mutant m) {
    std::set<State> seen; std::queue<State> todo;
    seen.insert(State{}); todo.push(State{});
    std::uint64_t edges = 0, accepted = 0;
    while (!todo.empty()) {
        State s = todo.front(); todo.pop();
        auto check = [&](Action a) {
            State next = s; bool ok = step(next, a, hybrid, m);
            ++edges; accepted += ok;
            if (!valid(s, next, a, ok, hybrid)) return false;
            if (seen.insert(next).second) todo.push(next);
            return true;
        };
        for (int i = 0; i < 2; ++i) {
            for (int f = 0; f < 8; ++f) if (!check({Stage, i, f})) return {false, seen.size(), edges, accepted};
            for (Op op : {Publish, Abort}) if (!check({op, i, 0})) return {false, seen.size(), edges, accepted};
        }
        for (int i = 0; i < 4; ++i) {
            if (!check({Pin, i, 0})) return {false, seen.size(), edges, accepted};
            for (int e = 1; e <= limit; ++e) if (!check({Release, i, e})) return {false, seen.size(), edges, accepted};
            for (int j = 0; j < 4; ++j) if (!check({Transfer, i, j})) return {false, seen.size(), edges, accepted};
        }
        for (int e = 1; e <= limit; ++e) if (!check({Retire, e, 0})) return {false, seen.size(), edges, accepted};
    }
    return {true, seen.size(), edges, accepted};
}
int main() {
    for (bool hybrid : {false, true}) {
        auto r = explore(hybrid, None);
        if (!r.safe) return 1;
        std::cout << (hybrid ? "hybrid" : "aot-only") << " states=" << r.states
                  << " edges=" << r.edges << " accepted=" << r.accepted << '\n';
    }
    for (Mutant m : {NoAuth, NoMode, NoStale, NoPin, NoLimit, BadTransfer}) {
        if (explore(false, m).safe) return 2;
    }
    std::cout << "6/6 weakened models rejected\nCODE_IMAGE_MODEL_PASS\n";
}
