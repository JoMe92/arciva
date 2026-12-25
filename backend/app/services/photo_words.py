"""The words of all descriptions in a form in which thousands of photos are ranked at once.

Reading and splitting the texts of a large library takes most of a minute. So the worker
prepares the words of each photo once, and a search only counts. The database throws the
words of a photo away when one of its texts changes, see photo_word_triggers.py. Until
the worker has prepared new ones, see word_preparation.py, the search reads these photos
itself, so none is missing.
"""

from __future__ import annotations

import re
import zlib
from collections import Counter
from collections.abc import Iterable, Sequence
from typing import NamedTuple, TypeAlias

import numpy as np

#: Raise it when `split_words`, `encode` or the text of a `Document` changes. The worker
#: then prepares all photos again.
VERSION = 1

_WORD = re.compile(r"[a-z0-9]+")
#: Each word is one number: what is left of its checksum, and how often it is there.
#: Two of a hundred thousand words may get the same number. That only adds a candidate.
_COUNT_BITS = 4
_MOST = (1 << _COUNT_BITS) - 1


def _stem(word: str) -> str:
    """Only so far that "walking", "walks" and "walked" meet."""
    for ending in ("ing", "ies", "es", "ed", "s", "y", "e"):
        if word.endswith(ending) and len(word) - len(ending) >= 3:
            return word[: -len(ending)]
    return word


def split_words(text: str) -> list[str]:
    return [_stem(word) for word in _WORD.findall(text.lower())]


def _number(word: str) -> int:
    return zlib.crc32(word.encode()) & ~_MOST


def encode(text: str) -> tuple[bytes, bytes]:
    """The numbers of the different words of a text, after two numbers in `sizes`: how
    many words it has, and how many of them are different."""
    words = split_words(text)
    numbers = [_number(w) | min(n, _MOST) for w, n in Counter(words).items()]
    sizes = np.array([len(words), len(numbers)], dtype="<u4")
    return sizes.tobytes(), np.array(numbers, dtype="<u4").tobytes()


#: The ID of a photo as 32 digits, see `as_stored`.
Key: TypeAlias = str
_DIGITS = 32


class Prepared(NamedTuple):
    """Photos with a description, in any order.

    All of them are in three long values, each photo at the same place. To make objects of
    each photo would take longer than the search itself.
    """

    ids: str = ""
    #: What `encode` made of the texts.
    sizes: bytes = b""
    words: bytes = b""

    @classmethod
    def of(cls, texts: Iterable[tuple[Key, str]]) -> Prepared:
        photos = [(key, *encode(text)) for key, text in texts]
        ids, sizes, words = zip(*photos) if photos else ((), (), ())
        return cls("".join(ids), b"".join(sizes), b"".join(words))

    def and_more(self, others: Prepared) -> Prepared:
        return Prepared(*(own + more for own, more in zip(self, others)))

    @property
    def count(self) -> int:
        return len(self.ids) // _DIGITS

    def key(self, place: int) -> Key:
        return self.ids[place * _DIGITS : (place + 1) * _DIGITS]

    def keys(self) -> list[Key]:
        return [self.key(place) for place in range(self.count)]


def rank(photos: Prepared, groups: Sequence[Sequence[str]]) -> list[Key]:
    """Photos with the words, by BM25. More ideas count more than more words."""
    ideas = [set(split_words(" ".join(group))) for group in groups]
    ideas = [idea for idea in ideas if idea]
    count = photos.count
    if not ideas or not count:
        return []
    wanted = np.unique([_number(word) for idea in ideas for word in idea]).astype("<u4")
    lengths, different = np.frombuffer(photos.sizes, dtype="<u4").reshape(-1, 2).T
    ends = np.cumsum(different)
    numbers = np.frombuffer(photos.words, dtype="<u4")
    # A look at the upper half of a number leaves few to be searched for.
    likely = np.zeros(1 << 16, dtype=bool)
    likely[wanted >> 16] = True
    places = np.flatnonzero(likely[np.frombuffer(photos.words, dtype="<u2")[1::2]])
    words = numbers[places] & ~np.uint32(_MOST)
    which = np.minimum(np.searchsorted(wanted, words), len(wanted) - 1)
    right = wanted[which] == words
    places, which = places[right], which[right]
    photo = np.searchsorted(ends, places, side="right")
    times = (numbers[places] & _MOST).astype(float)

    seen_in = np.bincount(which, minlength=len(wanted))
    weight = np.log(1 + (count - seen_in + 0.5) / (seen_in + 0.5))
    long = 1.2 * (0.25 + 0.75 * lengths / (lengths.mean() or 1))
    points = weight[which] * times * 2.2 / (times + long[photo])

    # Synonyms say the same again, so of each idea only the best word counts in full.
    score, met = np.zeros(count), np.zeros(count, dtype=int)
    for idea in ideas:
        own = np.isin(wanted, [_number(word) for word in idea])[which]
        best = np.zeros(count)
        np.maximum.at(best, photo[own], points[own])
        total = np.bincount(photo[own], points[own], minlength=count)
        met += total > 0
        score += best + 0.2 * (total - best)
    score *= met / len(ideas)
    found = np.flatnonzero(met)
    order = found[np.argsort(-score[found], kind="stable")]
    return [photos.key(place) for place in order.tolist()]
