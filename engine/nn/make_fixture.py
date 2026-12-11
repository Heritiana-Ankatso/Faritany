"""Make engine/tests/fixtures/net-*: a tiny random net, a position, and the
expected output from PyTorch, for the Rust test `tests/nn.rs`.   python3 engine/nn/make_fixture.py"""
import sys, os, json
import numpy as np, torch
sys.path.insert(0, os.path.dirname(__file__))
from train_net import Net, export, planes

torch.manual_seed(3)
net = Net(6, 2)
for m in net.modules():  # non-trivial batch norm statistics
    if isinstance(m, torch.nn.BatchNorm2d):
        m.running_mean.normal_(0, 0.3); m.running_var.uniform_(0.5, 1.5)
        m.weight.data.uniform_(0.5, 1.5); m.bias.data.normal_(0, 0.2)
net.eval()
out = os.path.join(os.path.dirname(__file__), "..", "tests", "fixtures")
os.makedirs(out, exist_ok=True)
export(net, os.path.join(out, "net.bin"))
w, h = 7, 5
rng = np.random.default_rng(1)
dots = "".join(str(rng.integers(0, 3)) for _ in range(w * h))
terr = "".join("0" for _ in range(w * h))
terr = terr[:10] + "1" + terr[11:]
turn, last = 2, 8
x = torch.tensor(planes(w, h, turn, last, dots, terr))[None]
with torch.no_grad():
    p, v = net(x)
json.dump({"w": w, "h": h, "turn": turn, "last": last, "dots": dots, "terr": terr,
           "policy": p[0].tolist(), "value": float(v[0])}, open(os.path.join(out, "net.json"), "w"))
print("fixture written")
