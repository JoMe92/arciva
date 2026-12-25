"""Trains the model that finds dust, see README.md.

    python train.py cut FOLDER
    python train.py learn FOLDER model.pt [--start OLD] [--steps 4000]
    python train.py hard FOLDER model.pt
    python train.py export model.pt ../../backend/app/data/dust.onnx
"""

from __future__ import annotations

import argparse
import multiprocessing
import os
import time
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
from scipy import ndimage
from torch import Tensor

from model import DustNet
from simulate import add_dust

SIDE = 288
SEEN = 160
BATCH = 8
Image.MAX_IMAGE_PIXELS = None


def cut(folder: Path) -> None:
    """Cuts pieces out of the photos, with the size that `dust.LONG_EDGE` gives."""
    rng = np.random.default_rng(0)
    pieces: dict[str, list[np.ndarray]] = {"train": [], "val": []}
    for kind, count in (("panoramas", 36), ("commons", 24)):
        for index, path in enumerate(sorted((folder / kind).glob("*.jpg"))):
            image = Image.open(path).convert("RGB")
            target = pieces["val" if index % 10 == 0 else "train"]
            for _ in range(count):
                if kind == "panoramas":
                    scale = rng.uniform(0.45, 1)
                else:
                    scale = min(1, rng.uniform(1600, 3400) / max(image.size))
                side = int(SIDE / scale)
                if min(image.size) <= side:
                    continue
                x = rng.integers(image.width - side)
                y = rng.integers(image.height - side)
                part = image.crop((x, y, x + side, y + side))
                part = part.resize((SIDE, SIDE), Image.Resampling.LANCZOS)
                target.append(np.asarray(part))
    for name, found in pieces.items():
        np.save(folder / f"{name}.npy", np.stack(found))
        print(name, len(found))


def make_batches(folder: Path, queue: Any, seed: int) -> None:
    pieces = np.load(folder / "train.npy", mmap_mode="r")
    rng = np.random.default_rng(seed)
    hard, chances = np.array([], int), np.array([])
    if (folder / "hard.npy").exists():
        wrong = np.load(folder / "hard.npy")
        hard = np.flatnonzero(wrong > 0.0008)
        chances = np.sqrt(wrong[hard]) / np.sqrt(wrong[hard]).sum()
    while True:
        batch = []
        for _ in range(BATCH):
            is_hard = hard.size and rng.random() < 0.45
            index = (
                rng.choice(hard, p=chances) if is_hard else rng.integers(len(pieces))
            )
            y, x = rng.integers(0, SIDE - SEEN + 1, 2)
            piece = np.array(pieces[index, y : y + SEEN, x : x + SEEN])
            count = 0 if is_hard and rng.random() < 0.5 else None
            batch.append(add_dust(piece, rng, count))
        queue.put([np.stack(part) for part in zip(*batch)])


def to_tensors(batch: list[np.ndarray]) -> tuple[Tensor, Tensor, Tensor]:
    """Photos, where dust is, and which places count, both in half the size."""
    photos, marked, unclear = (torch.from_numpy(part.copy()) for part in batch)
    images = photos.permute(0, 3, 1, 2).float() / 255
    wanted = F.max_pool2d(marked[:, None].float(), 2)
    counts = 1 - F.max_pool2d(unclear[:, None].float(), 2)
    return images, wanted, torch.maximum(counts, wanted)


def loss_of(answer: Tensor, wanted: Tensor, counts: Tensor) -> Tensor:
    found = torch.sigmoid(answer)
    each = F.binary_cross_entropy_with_logits(answer, wanted, reduction="none")
    right = torch.where(wanted > 0, found, 1 - found)
    weights = counts * torch.where(wanted > 0, 1.5, 1.0) * (1 - right) ** 2
    focal = (weights * each).sum() / (wanted.sum() + 200)
    both = 2 * (found * wanted * counts).sum() + 20
    return focal + 1 - both / ((found * counts).sum() + wanted.sum() + 20)


def rate(net: DustNet, batches: list[list[np.ndarray]]) -> str:
    """How many spots are found, and how many of those that are found are dust."""
    hits = spots = wrong = 0
    net.eval()
    for batch in batches:
        images, wanted, counts = to_tensors(batch)
        with torch.no_grad():
            answers = torch.sigmoid(net(images))[:, 0].numpy() > 0.5
        for answer, want, count in zip(
            answers, wanted[:, 0].numpy() > 0, counts[:, 0].numpy() > 0
        ):
            labels, number = ndimage.label(want)
            spots += number
            hits += sum(answer[labels == k].any() for k in range(1, number + 1))
            labels, number = ndimage.label(answer)
            fine = want | ~count
            wrong += sum(not fine[labels == k].any() for k in range(1, number + 1))
    return f"found {hits / spots:.3f}, right {hits / max(1, hits + wrong):.3f}"


def learn(folder: Path, target: Path, start: Path | None, steps: int) -> None:
    torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
    net = DustNet()
    if start:
        net.load_state_dict(torch.load(start))
    pieces = np.load(folder / "val.npy", mmap_mode="r")
    rng = np.random.default_rng(9)
    checks = []
    for _ in range(16):
        examples = [
            add_dust(np.array(pieces[rng.integers(len(pieces)), :256, :256]), rng)
            for _ in range(BATCH)
        ]
        checks.append([np.stack(part) for part in zip(*examples)])
    queue: Any = multiprocessing.Queue(12)
    multiprocessing.Process(
        target=make_batches, args=(folder, queue, time.time_ns()), daemon=True
    ).start()
    optimizer = torch.optim.AdamW(net.parameters(), weight_decay=1e-3)
    plan = torch.optim.lr_scheduler.OneCycleLR(optimizer, 3e-3, steps, pct_start=0.08)
    # The mean of the last steps is better than the last one.
    mean = {name: value.clone() for name, value in net.state_dict().items()}
    for step in range(1, steps + 1):
        images, wanted, counts = to_tensors(queue.get())
        loss = loss_of(net(images), wanted, counts)
        optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 2)
        optimizer.step()
        plan.step()
        for name, value in net.state_dict().items():
            if value.is_floating_point():
                mean[name].lerp_(value, 0.004 if step > 500 else 0.05)
            else:
                mean[name] = value.clone()
        if step % 400 == 0 or step == steps:
            best = DustNet()
            best.load_state_dict(mean)
            torch.save(mean, target)
            print(step, rate(best, checks), flush=True)


def find_hard(folder: Path, model: Path) -> None:
    """Remembers pieces without dust in which the model sees some."""
    net = DustNet()
    net.load_state_dict(torch.load(model))
    net.eval()
    pieces = np.load(folder / "train.npy", mmap_mode="r")
    wrong = np.zeros(len(pieces), np.float32)
    for start in range(0, len(pieces), 16):
        part = torch.from_numpy(np.array(pieces[start : start + 16]))
        with torch.no_grad():
            answer = torch.sigmoid(net(part.permute(0, 3, 1, 2).float() / 255))
        wrong[start : start + 16] = (answer > 0.35).float().mean((1, 2, 3)).numpy()
    np.save(folder / "hard.npy", wrong)
    print((wrong > 0).sum(), "of", len(wrong))


class Answer(torch.nn.Module):
    def __init__(self, net: DustNet) -> None:
        super().__init__()
        self.net = net

    def forward(self, image: Tensor) -> Tensor:
        return torch.sigmoid(self.net(image))


def export(model: Path, target: Path) -> None:
    net = DustNet()
    net.load_state_dict(torch.load(model))
    net.eval()
    torch.onnx.export(
        Answer(net),
        (torch.rand(1, 3, 256, 256),),
        str(target),
        input_names=["image"],
        output_names=["dust"],
        dynamic_axes={
            "image": {2: "height", 3: "width"},
            "dust": {2: "half_height", 3: "half_width"},
        },
        opset_version=17,
        dynamo=False,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=["cut", "learn", "hard", "export"])
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path, nargs="?")
    parser.add_argument("--start", type=Path)
    parser.add_argument("--steps", type=int, default=4000)
    options = parser.parse_args()
    if options.task == "cut":
        cut(options.source)
    elif options.task == "learn":
        learn(options.source, options.target, options.start, options.steps)
    elif options.task == "hard":
        find_hard(options.source, options.target)
    else:
        export(options.source, options.target)
