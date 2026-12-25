"""Photos and videos that libraries in C and C++ have to read.

LibRaw, libheif and FFmpeg read files that anybody can prepare, and new errors in them
are found all the time. So they never run in the processes that know the password of the
database and can reach the photos of all users. They run in `child.py`, which gets one
open file, gives back pixels, and cannot open files or connections itself.

`pool.py` starts these processes and hands them the files.
"""

#: Of sound that is given back: 16-bit stereo, as in most videos.
SOUND_RATE = 48_000
