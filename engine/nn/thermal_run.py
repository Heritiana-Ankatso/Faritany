"""Run a command and keep the machine cool: pause it when hot, resume when cooled.

    python3 engine/nn/thermal_run.py [--pause 85] [--resume 70] [--log temps.csv] -- CMD ARGS...

Laptop CPUs boost to 90-100 C for a second or two, so the pause uses the average of the last
--window seconds (default 20): pause when that average reaches --pause (default 85), or at once
when a single reading reaches --hard (default 97); resume when a reading is at or below
--resume (default 70). With --duty D (0 to 1) the job also runs in short slices, like cpulimit: running for D of every
--slice seconds (default 0.2) and stopped for the rest, so the CPU never reaches its boost
heat. Reads the CPU package temperature (Linux /sys/class/hwmon: coretemp or k10temp, else
thermal_zone) and the NVIDIA GPU temperature (`nvidia-smi`), every 2 seconds. When the hotter
of the two reaches --pause, the command and all its child processes are stopped (SIGSTOP:
nothing is lost, the job just waits); when both are at or below --resume they continue
(SIGCONT). The command runs at the lowest CPU priority (nice 19). If no sensor can be read it
refuses to start (use --no-sensor to override). Does not touch fans, power limits or governors.
Exit code is the command's.
"""
import argparse, glob, os, signal, subprocess, sys, time


def cpu_temp():
    best = None
    for hw in glob.glob("/sys/class/hwmon/hwmon*"):
        try:
            name = open(hw + "/name").read().strip()
        except OSError:
            continue
        if name not in ("coretemp", "k10temp", "zenpower", "cpu_thermal"):
            continue
        for f in glob.glob(hw + "/temp*_input"):
            try:
                v = int(open(f).read()) / 1000.0
            except (OSError, ValueError):
                continue
            best = v if best is None else max(best, v)
    if best is None:
        for f in glob.glob("/sys/class/thermal/thermal_zone*/temp"):
            try:
                v = int(open(f).read()) / 1000.0
            except (OSError, ValueError):
                continue
            best = v if best is None else max(best, v)
    return best


def gpu_temp():
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader,nounits"],
                             capture_output=True, text=True, timeout=5).stdout.split()
        return max(float(x) for x in out) if out else None
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


def hottest():
    fake = os.environ.get("THERMAL_FAKE_FILE")  # for tests: a file holding a temperature
    if fake:
        try:
            v = float(open(fake).read())
            return v, v, None
        except (OSError, ValueError):
            pass
    t = [x for x in (cpu_temp(), gpu_temp()) if x is not None]
    return (max(t) if t else None), cpu_temp(), gpu_temp()


def descendants(pid):
    """pid and all its descendants (from /proc)."""
    kids = {}
    for p in glob.glob("/proc/[0-9]*/stat"):
        try:
            s = open(p).read()
            ppid = int(s[s.rindex(")") + 2:].split()[1])
            kids.setdefault(ppid, []).append(int(p.split("/")[2]))
        except (OSError, ValueError):
            continue
    out, todo = [], [pid]
    while todo:
        x = todo.pop()
        out.append(x)
        todo += kids.get(x, [])
    return out


def signal_tree(pid, sig):
    for p in descendants(pid):
        try:
            os.kill(p, sig)
        except OSError:
            pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pause", type=float, default=85)
    ap.add_argument("--resume", type=float, default=70)
    ap.add_argument("--poll", type=float, default=2)
    ap.add_argument("--duty", type=float, default=1.0, help="share of time the job runs, in slices")
    ap.add_argument("--slice", type=float, default=0.2, help="length of one slice in seconds")
    ap.add_argument("--window", type=float, default=20, help="seconds averaged for the pause")
    ap.add_argument("--hard", type=float, default=97, help="pause at once above this single reading")
    ap.add_argument("--log", default=None, help="CSV of time, cpu, gpu, state")
    ap.add_argument("--no-sensor", action="store_true")
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    a = ap.parse_args()
    cmd = a.cmd[1:] if a.cmd and a.cmd[0] == "--" else a.cmd
    if not cmd:
        sys.exit("no command")
    h, c, g = hottest()
    if h is None and not a.no_sensor:
        sys.exit("no temperature sensor can be read; refusing to run (use --no-sensor)")
    if h is not None and h >= a.hard:
        print(f"already at {h:.0f} C: waiting to cool to {a.resume:.0f} first", flush=True)
        while True:
            time.sleep(a.poll)
            h, c, g = hottest()
            if h is None or h <= a.resume:
                break
    proc = subprocess.Popen(["nice", "-n", "19"] + cmd)
    log = open(a.log, "a") if a.log else None
    paused, paused_total, t0 = False, 0.0, time.time()
    recent = []
    nwin = max(1, int(a.window / a.poll))
    def stop(*_):
        signal_tree(proc.pid, signal.SIGCONT)
        proc.terminate()
    signal.signal(signal.SIGTERM, stop); signal.signal(signal.SIGINT, stop)
    sliced = a.duty < 1.0
    def nap(seconds):
        """Sleep `seconds`; while the job is not paused by heat, run it for duty of each slice."""
        end = time.time() + seconds
        while time.time() < end and proc.poll() is None:
            if sliced and not paused:
                signal_tree(proc.pid, signal.SIGCONT)
                time.sleep(a.slice * a.duty)
                signal_tree(proc.pid, signal.SIGSTOP)
                time.sleep(a.slice * (1 - a.duty))
            else:
                time.sleep(min(0.2, max(0.0, end - time.time())))
    while proc.poll() is None:
        nap(a.poll)
        h, c, g = hottest()
        if h is not None:
            recent = (recent + [h])[-nwin:]
            avg = sum(recent) / len(recent)
            hot = h >= a.hard or (len(recent) >= nwin and avg >= a.pause)
            if not paused and hot:
                signal_tree(proc.pid, signal.SIGSTOP); paused = True
                print(f"[thermal] {h:.0f} C now, {avg:.0f} C average (cpu {c}, gpu {g}): paused", flush=True)
            elif paused and h <= a.resume:
                signal_tree(proc.pid, signal.SIGCONT if not sliced else 0); paused = False; recent = []
                print(f"[thermal] {h:.0f} C: resumed", flush=True)
        if paused:
            paused_total += a.poll
        if log:
            log.write(f"{time.time() - t0:.0f},{c},{g},{'paused' if paused else 'run'}\n"); log.flush()
    signal_tree(proc.pid, signal.SIGCONT)
    print(f"[thermal] finished; paused about {paused_total:.0f} s of {time.time() - t0:.0f} s", flush=True)
    sys.exit(proc.returncode)


main()
