// Native command-line front end for kd_harness.cpp, for engine matches (engine/match).
// Lines on stdin, answers "= ..." or "? ..." followed by an empty line, like our engine:
//   open MODEL            load the net (once)
//   newgame W H AGAIN     new empty board (AGAIN 1: the capturer plays again)
//   play X Y              play for the side to move (0-based)
//   set visits N | set time MS | set seed S | set threads N (ignored)
//   bestmove              search, answer "X Y", or "none" when KataGo has no move
// The search is the app's (kd_search), so a match measures the KataGoDots the app runs.
#include <cstdio>
#include <iostream>
#include <sstream>
#include <string>

extern "C" {
int kd_open(const char*, int, int, int);
void kd_new();
void kd_begin(int);
int kd_play(int, int, int);
int kd_next();
int kd_search(int, int, float, unsigned);
int kd_playouts();
int kd_label();
float kd_label_value();
float kd_label_policy(int);
const char* kd_error();
}

int main() {
  std::string model, line;
  int w = 0, h = 0, again = -1, visits = 64, ms = 1000000;
  unsigned seed = 1;
  std::ios::sync_with_stdio(false);
  auto ok = [](const std::string& s) { std::cout << "= " << s << "\n\n" << std::flush; };
  auto bad = [](const std::string& s) { std::cout << "? " << s << "\n\n" << std::flush; };
  while (std::getline(std::cin, line)) {
    std::istringstream in(line);
    std::string cmd;
    in >> cmd;
    if (cmd == "open") { in >> model; ok(""); }
    else if (cmd == "newgame") {
      int nw, nh, na;
      in >> nw >> nh >> na;
      if (nw != w || nh != h || na != again) {
        if (kd_open(model.c_str(), nw, nh, na) != 0) { bad(kd_error()); continue; }
        w = nw; h = nh; again = na;
      }
      kd_new();
      kd_begin(0);
      ok("");
    } else if (cmd == "play") {
      int x, y;
      in >> x >> y;
      if (kd_play(x, y, kd_next())) ok(""); else bad("illegal");
    } else if (cmd == "set") {
      std::string k; long v;
      in >> k >> v;
      if (k == "visits") visits = (int)v;
      else if (k == "time") ms = (int)v;
      else if (k == "seed") seed = (unsigned)v;
      ok("");
    } else if (cmd == "label") {
      // label: one net evaluation: "value p:prob p:prob ..." over points with prob >= 0.0005
      if (kd_label() != 0) { bad(kd_error()); continue; }
      std::ostringstream o;
      o << kd_label_value();
      for (int i = 0; i < w * h; i++) { float p = kd_label_policy(i); if (p >= 0.0005f) o << ' ' << i << ':' << p; }
      ok(o.str());
    } else if (cmd == "bestmove") {
      int m = kd_search(visits, ms, 1.1f, seed);
      if (m == -2) bad(kd_error());
      else if (m < 0) ok("none");
      else { std::fprintf(stderr, "playouts %d\n", kd_playouts()); ok(std::to_string(m % w) + " " + std::to_string(m / w)); }
    } else if (cmd == "quit") break;
    else bad("unknown command");
  }
}
