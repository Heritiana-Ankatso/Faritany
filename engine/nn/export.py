"""Write a trained model as the file the engine reads (engine/src/net.rs).

    python3 engine/nn/export.py model.pt network.fnn
"""
import struct
import sys

import torch

from train import Net


def fold(conv, norm):
    """A convolution followed by batch normalisation, as one convolution."""
    scale = norm.weight / torch.sqrt(norm.running_var + norm.eps)
    return conv.weight * scale[:, None, None, None], norm.bias - norm.running_mean * scale


def main():
    saved = torch.load(sys.argv[1], map_location="cpu", weights_only=True)
    net = Net(saved["channels"], saved["blocks"])
    net.load_state_dict(saved["state"])
    net.eval()
    layers = [fold(net.stem, net.stem_n)]
    for block in net.blocks:
        layers += [fold(block.a, block.an), fold(block.b, block.bn)]
    layers.append((net.policy.weight, net.policy.bias))
    with open(sys.argv[2], "wb") as out:
        out.write(b"FNN1" + struct.pack("<II", saved["channels"], saved["blocks"]))
        for weights, bias in layers:
            for t in (weights, bias):
                out.write(t.detach().contiguous().numpy().astype("<f4").tobytes())


if __name__ == "__main__":
    main()
