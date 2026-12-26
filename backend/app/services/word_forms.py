"""What a search for words does not need, and other forms of its words.

Somebody who looks for "Women on a cliff" means what "woman cliff" finds.
"""

from __future__ import annotations

import re

#: Articles, prepositions and the like, in English and German. Words that are also a noun
#: of the other language are missing, and those that exclude something, such as "without".
FILLERS = frozenset(
    "a an the and or of in on at to for from by with into is are "
    "der die das den dem des ein eine einen einem einer eines und oder "
    "auf an am im in ins aus bei beim mit von vom zu zum zur fur vor".split()
)

_PLURALS = {
    "child": "children",
    "foot": "feet",
    "goose": "geese",
    "knife": "knives",
    "leaf": "leaves",
    "man": "men",
    "mouse": "mice",
    "person": "people",
    "scarf": "scarves",
    "shelf": "shelves",
    "tooth": "teeth",
    "wife": "wives",
    "wolf": "wolves",
    "woman": "women",
}
#: German plurals follow no rule, so these are frequent words of photos. Without accents,
#: as the search compares. A search for the singular finds them anyway.
_GERMAN_PLURALS = {
    "auto": "autos",
    "bach": "bache",
    "baum": "baume",
    "berg": "berge",
    "bild": "bilder",
    "blatt": "blatter",
    "blume": "blumen",
    "boot": "boote",
    "brucke": "brucken",
    "burg": "burgen",
    "dorf": "dorfer",
    "feld": "felder",
    "fluss": "flusse",
    "frau": "frauen",
    "freund": "freunde",
    "haus": "hauser",
    "hund": "hunde",
    "insel": "inseln",
    "katze": "katzen",
    "kind": "kinder",
    "kirche": "kirchen",
    "klippe": "klippen",
    "kuh": "kuhe",
    "landschaft": "landschaften",
    "mann": "manner",
    "maus": "mause",
    "mensch": "menschen",
    "pferd": "pferde",
    "pflanze": "pflanzen",
    "schaf": "schafe",
    "schiff": "schiffe",
    "see": "seen",
    "stadt": "stadte",
    "stein": "steine",
    "strand": "strande",
    "strasse": "strassen",
    "tier": "tiere",
    "wald": "walder",
    "welle": "wellen",
    "wolke": "wolken",
    "zug": "zuge",
}
_OTHER = {**_PLURALS, **{plural: one for one, plural in _PLURALS.items()}}
_OTHER |= {plural: one for one, plural in _GERMAN_PLURALS.items()}


def without_fillers(words: list[str]) -> list[str]:
    """All of them if nothing else is left, as "On" may be the name of a project."""
    return [word for word in words if word not in FILLERS] or words


def other_forms(word: str) -> set[str]:
    """Singular or plural of a word, in English and for frequent German words.

    Without plurals such as "cliffs", as the search for "cliff" finds them anyway.
    """
    if not (word.isascii() and word.isalpha() and len(word) >= 3):
        return set()
    if word in _OTHER:
        return {_OTHER[word]}
    if len(word) < 4:
        return set()
    if word.endswith("ies"):
        return {f"{word[:-3]}y"}
    if word.endswith("y") and word[-2] not in "aeiou":
        return {f"{word[:-1]}ies"}
    if word.endswith(("ss", "us", "is")) or not word.endswith("s"):
        return set()
    if word.endswith(("ses", "xes", "zes", "ches", "shes")):
        return {word[:-1], word[:-2]}
    return {word[:-1]}


def is_short(form: str) -> bool:
    """Whether a form only counts as a word of its own: "cats" is not in "location"."""
    return len(form) < 4


def is_in(form: str, text: str) -> bool:
    if is_short(form):
        return bool(re.search(rf"(?<![a-z0-9]){re.escape(form)}(?![a-z0-9])", text))
    return form in text
