"""Six words that both sides of a connection show, so that people can compare them.

They follow from the keys of both, so they differ if somebody is in between. 256 words,
each of them eight bits.

Six words alone would not be enough: with a fast computer, somebody in between finds two
keys that give the same words. So both sides add a random number. The storage first sends
only the checksum of its own, then gets the one of the server, and shows its own last.
Whoever is in between has to decide before knowing both, and has one attempt.
"""

from __future__ import annotations

import secrets
from hashlib import sha256

WORDS = """
acid acorn actor airport album alarm amber angle ankle apple april apron arena arrow atlas
attic autumn bacon badge baker bamboo banana banjo barrel basil basket beach beard
beaver bench berry bicycle birch bishop blanket blossom board bonfire border bottle
bridge brick broom bucket butter button cabin cactus camel camera candle canoe canvas
carpet carrot castle cellar cement chair chalk cherry chess chimney cider cinema
circus clock cloud clover coffee comet copper coral cotton cousin cradle crayon cricket
crown crystal cushion daisy dancer desert diary dinner dolphin donkey dragon drawer
drum eagle early earth easel echo eleven elbow emerald engine evening fabric falcon
feather fence ferry fiddle finger flame flute forest fossil fountain fox garden garlic
ginger giraffe glacier globe glove goose granite grape guitar hammer harbor harvest hazel
hedge helmet hero honey horse hotel iceberg igloo index insect island ivory jacket jelly
jigsaw jungle kettle kitchen kitten ladder lagoon lamp lantern laurel lemon letter lily
lion lizard lobster magnet mango maple marble market meadow melon mirror mitten monkey
moon mosaic motor mountain museum mustard napkin needle nephew nickel noodle north nutmeg
oasis ocean olive onion orange orchid otter oven owl paddle palace panda paper parrot
pasta peach pebble pencil pepper piano pigeon pillow pilot pirate planet plum pocket
poem polar pony potato prism pumpkin puzzle quartz rabbit radio raven ribbon river robin
rocket saddle sailor salmon sandal saturn scarf school silver spoon tiger tulip velvet
tunnel turtle umbrella uncle valley vanilla vase village violet violin volcano walnut
whistle willow window winter wizard yellow zebra zipper
""".split()


def new_number() -> str:
    return secrets.token_hex(32)


def commitment(number: str) -> str:
    return sha256(f"arciva-commitment-1\n{number}".encode()).hexdigest()


def words(identity: str, public_key: str, theirs: str, ours: str) -> str:
    """``theirs`` is the number of the storage, and ``ours`` the one of the server."""
    text = f"arciva-words-2\n{identity}\n{public_key}\n{theirs}\n{ours}"
    digest = sha256(text.encode()).digest()
    return " ".join(WORDS[number] for number in digest[:6])
