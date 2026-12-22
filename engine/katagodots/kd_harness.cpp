// Faritany <-> KataGoDots bridge: a single-threaded Dots position, the neural net
// evaluation of KataGoDots (patched to run on the calling thread) and a small PUCT
// search, behind a plain C interface for WebAssembly (and a native test build).
//
// KataGoDots is MIT licensed, Copyright David J Wu ("lightvector") and others, see
// engine/katagodots/LICENSE-KataGo. Blue is KataGo's black (P_BLACK), Red its white.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

#include "../core/config_parser.h"
#include "../core/global.h"
#include "../core/rand.h"
#include "../core/test.h"
#include "../game/board.h"
#include "../game/boardhistory.h"
#include "../game/rules.h"
#include "../neuralnet/nneval.h"
#include "../neuralnet/nninputs.h"
#include "../neuralnet/nninterface.h"
#include "../neuralnet/modelversion.h"

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define KD_API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define KD_API extern "C"
#endif

namespace {

struct State {
  std::string modelPath;
  std::unique_ptr<NNEvaluator> eval;
  int w = 0, h = 0;
  bool captureAgain = false;
  std::unique_ptr<Board> bp;
  std::unique_ptr<BoardHistory> hp;
  Player next = P_BLACK;
  bool inited = false;
  // Last search results.
  struct RootMove { int x, y, visits; float winrate; };
  std::vector<RootMove> root;
  int playouts = 0;
  float rootWin = 0.5f;
  std::string error;
};
State S;

using Clock = std::chrono::steady_clock;

struct Node {
  Loc move = Board::NULL_LOC;  // the move that led here
  float prior = 0;
  int visits = 0;
  double sum = 0;       // sum of values from the view of the player who moved into this node
  Player mover = P_BLACK;
  Player toPlay = P_BLACK;  // who moves at this node
  bool expanded = false;
  bool terminal = false;
  float terminalValue = 0;  // for toPlay
  std::vector<std::unique_ptr<Node>> kids;
};

int caps(const Board& b, Player pla) {
  // Dots a player holds: enemy dots captured (numBlackCaptures counts black's dots lost).
  return pla == P_BLACK ? b.numWhiteCaptures : b.numBlackCaptures;
}

Player afterMove(const Board& before, const Board& after, Player pla) {
  if (S.captureAgain && caps(after, pla) > caps(before, pla)) return pla;
  return getOpp(pla);
}

// Value for `pla`, -1..1, and fills `node` children priors.
float expand(Node& n, const Board& board, BoardHistory& hist) {
  Player pla = n.toPlay;
  hist.setPresumedNextMovePla(pla);
  std::vector<Loc> legal;
  for (int y = 0; y < board.y_size; y++)
    for (int x = 0; x < board.x_size; x++) {
      Loc l = Location::getLoc(x, y, board.x_size);
      if (board.getColor(l) == C_EMPTY && hist.isLegal(board, l, pla)) legal.push_back(l);
    }
  n.expanded = true;
  if (legal.empty()) {
    n.terminal = true;
    int mine = caps(board, pla), theirs = caps(board, getOpp(pla));
    n.terminalValue = mine > theirs ? 1.f : mine < theirs ? -1.f : 0.f;
    return n.terminalValue;
  }
  NNResultBuf buf;
  buf.hasResult = false;
  buf.includeOwnerMap = false;
  buf.errorLogLockout = false;
  MiscNNInputParams params;
  params.symmetry = 0;
  S.eval->evaluate(board, hist, pla, params, buf, true, false);
  const NNOutput& out = *buf.result;
  float whiteWin = out.whiteWinProb, whiteLoss = out.whiteLossProb;
  float v = pla == P_WHITE ? whiteWin - whiteLoss : whiteLoss - whiteWin;
  std::vector<std::pair<float, Loc>> cand;
  float sum = 0;
  for (Loc l : legal) {
    int pos = NNPos::locToPos(l, board.x_size, out.nnXLen, out.nnYLen);
    float p = out.policyProbs[pos];
    if (p > 0) { cand.push_back({p, l}); sum += p; }
  }
  if (cand.empty()) for (Loc l : legal) { cand.push_back({1.f, l}); sum += 1.f; }
  std::sort(cand.begin(), cand.end(), [](auto& a, auto& b) { return a.first > b.first; });
  if (cand.size() > 48) { cand.resize(48); sum = 0; for (auto& c : cand) sum += c.first; }
  for (auto& c : cand) {
    auto k = std::make_unique<Node>();
    k->move = c.second;
    k->prior = c.first / sum;
    k->mover = pla;
    n.kids.push_back(std::move(k));
  }
  return v;
}

}  // namespace

KD_API const char* kd_error() { return S.error.c_str(); }

// Load the model and prepare the net for a board of this size. Returns 0 when fine.
KD_API int kd_open(const char* modelPath, int w, int h, int captureAgain) {
  try {
    S.error.clear();
    static bool globals = false;
    if (!globals) {
      Board::initHash();
      ScoreValue::initTables();
      globals = true;
    }
    S.eval.reset();
    ConfigParser cfg;
    Logger* logger = nullptr;
    S.eval = std::make_unique<NNEvaluator>(
        "kd", modelPath, "", logger, 1, w, h, true, true, 10, 8, false, "", enabled_t::False, 0,
        std::vector<int>{}, "kd", false, 0, cfg, true);
    S.w = w; S.h = h; S.captureAgain = captureAgain != 0;
    S.inited = false;
    return 0;
  } catch (std::exception& e) {
    S.error = e.what();
    return 1;
  } catch (...) {
    S.error = "unknown error";
    return 2;
  }
}

// Start a game: a start position is placed by kd_stone, then kd_begin.
KD_API void kd_new() {
  Rules rules = Rules::DEFAULT_DOTS;
  rules.dotsCaptureEmptyBases = false;
  S.bp = std::make_unique<Board>(S.w, S.h, rules);
  S.next = P_BLACK;
}
KD_API void kd_stone(int x, int y, int player) {
  S.bp->setStone(Location::getLoc(x, y, S.w), player == 0 ? P_BLACK : P_WHITE);
}
KD_API void kd_begin(int firstPlayer) {
  S.next = firstPlayer == 0 ? P_BLACK : P_WHITE;
  S.hp = std::make_unique<BoardHistory>(*S.bp, S.next, S.bp->rules, 0, BoardHistoryModes());
  S.inited = true;
}
// 1 when played, 0 when illegal
KD_API int kd_play(int x, int y, int player) {
  Player pla = player == 0 ? P_BLACK : P_WHITE;
  Loc l = Location::getLoc(x, y, S.w);
  if (!S.hp->isLegalTolerant(*S.bp, l, pla)) return 0;
  Board before = *S.bp;
  S.hp->makeBoardMoveTolerant(*S.bp, l, pla);
  S.next = afterMove(before, *S.bp, pla);
  return 1;
}
KD_API int kd_next() { return S.next == P_BLACK ? 0 : 1; }
KD_API int kd_captures(int player) { return caps(*S.bp, player == 0 ? P_BLACK : P_WHITE); }

// Search for the player to move; returns the best point (y*w+x) or -1.
KD_API int kd_search(int maxVisits, int maxMs, float cpuct, unsigned seed) {
  try {
    S.error.clear();
    S.root.clear();
    S.playouts = 0;
    auto t0 = Clock::now();
    Node root;
    root.toPlay = S.next;
    {
      Board b = *S.bp;
      BoardHistory hh = *S.hp;
      float v = expand(root, b, hh);
      root.visits = 1;
      root.sum = 0;
      S.rootWin = 0.5f + 0.5f * v;
      if (root.terminal) return -1;
    }
    for (int it = 0; it < maxVisits; it++) {
      if (it > 0 && std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now() - t0).count() >= maxMs) break;
      Board b = *S.bp;
      BoardHistory hh = *S.hp;
      std::vector<Node*> path;
      Node* n = &root;
      path.push_back(n);
      float v;  // value for n->toPlay at the leaf
      while (true) {
        if (!n->expanded) { v = expand(*n, b, hh); break; }
        if (n->terminal) { v = n->terminalValue; break; }
        // select
        double total = 0;
        for (auto& k : n->kids) total += k->visits;
        double sq = std::sqrt(total + 1);
        double parentQ = n->visits > 0 && n != &root ? 0 : 0;
        (void)parentQ;
        // first-play urgency: unvisited kids get the best visited value minus a reduction
        Node* best = nullptr;
        double bestScore = -1e30;
        double seen = 0, seenN = 0;
        for (auto& k : n->kids) if (k->visits > 0) {
          // k's value for n->toPlay
          double q = k->sum / k->visits;
          seen += (k->mover == n->toPlay ? q : -q) * k->visits; seenN += k->visits;
        }
        double fpu = seenN > 0 ? seen / seenN - 0.2 : -0.2;
        for (auto& k : n->kids) {
          double q = fpu;
          if (k->visits > 0) q = k->sum / k->visits;
          double s = q + cpuct * k->prior * sq / (1 + k->visits);
          if (s > bestScore) { bestScore = s; best = k.get(); }
        }
        Board before = b;
        hh.makeBoardMoveAssumeLegal(b, best->move, n->toPlay, NULL);
        best->toPlay = afterMove(before, b, n->toPlay);
        n = best;
        path.push_back(n);
      }
      // back up: value v is for path.back()->toPlay; every node stores its value for its mover.
      for (int i = (int)path.size() - 1; i >= 0; i--) {
        Node* m = path[i];
        double forMover = (m->toPlay == m->mover) ? v : -v;
        if (i == (int)path.size() - 1) {
          // v is for toPlay of leaf
        }
        m->sum += forMover;
        m->visits++;
        // convert v to the parent's toPlay view
        if (i > 0) {
          Node* par = path[i - 1];
          if (par->toPlay != m->toPlay) v = -v;
        }
      }
      S.playouts++;
    }
    int bestVisits = -1;
    Loc bestMove = -1;
    for (auto& k : root.kids) {
      float wr = k->visits > 0 ? 0.5f + 0.5f * (float)(k->sum / k->visits) : 0.f;
      int x = Location::getX(k->move, S.w), y = Location::getY(k->move, S.w);
      S.root.push_back({x, y, k->visits, wr});
      if (k->visits > bestVisits) { bestVisits = k->visits; bestMove = k->move; }
    }
    if (bestMove < 0) return -1;
    return Location::getY(bestMove, S.w) * S.w + Location::getX(bestMove, S.w);
  } catch (std::exception& e) {
    S.error = e.what();
    return -2;
  } catch (...) {
    S.error = "unknown error";
    return -2;
  }
}
// One net evaluation of the current position, for training data: the value for the
// player to move (-1..1) and the policy over the legal points (sums to 1).
static std::vector<float> g_label;
static float g_labelValue = 0;
KD_API int kd_label() {
  try {
    S.error.clear();
    g_label.assign((size_t)S.w * S.h, 0.f);
    Board b = *S.bp;
    BoardHistory hh = *S.hp;
    Player pla = S.next;
    hh.setPresumedNextMovePla(pla);
    NNResultBuf buf;
    buf.hasResult = false;
    buf.includeOwnerMap = false;
    buf.errorLogLockout = false;
    MiscNNInputParams params;
    params.symmetry = 0;
    S.eval->evaluate(b, hh, pla, params, buf, true, false);
    const NNOutput& out = *buf.result;
    g_labelValue = pla == P_WHITE ? out.whiteWinProb - out.whiteLossProb : out.whiteLossProb - out.whiteWinProb;
    float sum = 0;
    for (int y = 0; y < b.y_size; y++)
      for (int x = 0; x < b.x_size; x++) {
        Loc l = Location::getLoc(x, y, b.x_size);
        if (b.getColor(l) == C_EMPTY && hh.isLegal(b, l, pla)) {
          float p = out.policyProbs[NNPos::locToPos(l, b.x_size, out.nnXLen, out.nnYLen)];
          if (p > 0) { g_label[(size_t)y * S.w + x] = p; sum += p; }
        }
      }
    if (sum > 0) for (auto& p : g_label) p /= sum;
    return 0;
  } catch (std::exception& e) {
    S.error = e.what();
    return 1;
  }
}
KD_API float kd_label_value() { return g_labelValue; }
KD_API float kd_label_policy(int i) { return g_label[i]; }
KD_API int kd_playouts() { return S.playouts; }
KD_API float kd_root_win() { return S.rootWin; }
KD_API int kd_root_count() { return (int)S.root.size(); }
KD_API int kd_root_get(int i, int field) {
  const auto& r = S.root[i];
  switch (field) { case 0: return r.x; case 1: return r.y; case 2: return r.visits; default: return (int)(r.winrate * 1000); }
}
