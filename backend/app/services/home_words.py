"""Six words that both sides of a connection show, so that people can compare them.

They follow from the keys of both. Somebody in between has other keys, so the words
differ. 256 words, each of them eight bits.
"""

from __future__ import annotations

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


def words(identity: str, public_key: str) -> str:
    digest = sha256(f"arciva-words-1\n{identity}\n{public_key}".encode()).digest()
    return " ".join(WORDS[number] for number in digest[:6])
