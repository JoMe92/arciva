"""The network that finds dust: a small U-Net that a Raspberry Pi can run."""

from __future__ import annotations

import torch
import torch.nn.functional as F
from torch import Tensor, nn

CHANNELS = (16, 24, 40, 64, 96)


def separable(before: int, after: int, stride: int = 1) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(before, before, 3, stride, 1, groups=before, bias=False),
        nn.BatchNorm2d(before),
        nn.Conv2d(before, after, 1, bias=False),
        nn.BatchNorm2d(after),
        nn.ReLU(inplace=True),
    )


class Residual(nn.Module):
    def __init__(self, channels: int) -> None:
        super().__init__()
        self.a = separable(channels, channels)
        # The last part has no ReLU, that comes after the sum.
        self.b = nn.Sequential(*list(separable(channels, channels))[:-1])

    def forward(self, x: Tensor) -> Tensor:
        return F.relu(x + self.b(self.a(x)))


class DustNet(nn.Module):
    """From RGB between 0 and 1, whose sides are multiples of 32, to half the size."""

    def __init__(self) -> None:
        super().__init__()
        steps = list(zip(CHANNELS, CHANNELS[1:]))
        first = CHANNELS[0]
        self.stem = nn.Sequential(
            nn.Conv2d(6, first, 5, 2, 2, bias=False),
            nn.BatchNorm2d(first),
            nn.ReLU(inplace=True),
            separable(first, first),
        )
        self.down = nn.ModuleList(
            nn.Sequential(separable(a, b, 2), Residual(b), Residual(b))
            for a, b in steps
        )
        self.lat = nn.ModuleList(nn.Conv2d(b, a, 1) for a, b in steps)
        self.up = nn.ModuleList(separable(a, a) for a, _ in steps)
        self.head = nn.Conv2d(first, 1, 1)
        # Almost no pixel shows dust.
        nn.init.constant_(self.head.bias, -4)

    def forward(self, x: Tensor) -> Tensor:
        # Dust is often only a few levels darker, so the network also sees the
        # difference to the surroundings, enlarged.
        around = F.interpolate(
            F.avg_pool2d(x, 32), scale_factor=32.0, mode="bilinear", align_corners=False
        )
        x = torch.cat([x - 0.5, ((x - around) * 8).clamp(-3, 3)], 1)
        x = self.stem(x)
        kept = []
        for down in self.down:
            kept.append(x)
            x = down(x)
        for level in reversed(range(len(kept))):
            x = F.interpolate(self.lat[level](x), scale_factor=2.0, mode="nearest")
            x = self.up[level](kept[level] + x)
        return self.head(x)
