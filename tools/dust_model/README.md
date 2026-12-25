# The model that finds dust

`backend/app/data/dust.onnx` finds the spots that dust on the sensor leaves in photos. There was no free model for this, so it is our own: a U-Net with 107,000 numbers, small enough for a Raspberry Pi and for the repository.

It never saw a photo of a user. It learned from photos under CC0, from [Poly Haven](https://polyhaven.com/license) and Wikimedia Commons, to which `simulate.py` adds the shadows of dust. The same is known about these for every photo, which nobody could mark by hand. The model is part of Arciva and has its licence.

## Train it again

The tools are not part of Arciva. In an environment of their own:

```bash
pip install torch numpy scipy pillow onnx httpx
cd tools/dust_model
python fetch.py /tmp/dust                      # about 3 GB
python train.py cut /tmp/dust
python train.py learn /tmp/dust first.pt
python train.py hard /tmp/dust first.pt        # pieces in which it is wrong
python train.py learn /tmp/dust second.pt --start first.pt --steps 2800
python train.py export second.pt ../../backend/app/data/dust.onnx
```

This takes some hours on a processor. `learn` prints how many spots of the simulation are found, and how many of the found ones are dust. That number alone says little: also look at real photos, for example those in the category [Images with dust spots](https://commons.wikimedia.org/wiki/Category:Images_with_dust_spots). Do not add them to the repository.

`dust.LONG_EDGE` in the backend and the scale of the pieces in `train.py` belong together, as the model knows how large dust is.
