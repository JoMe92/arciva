"""What a question says about date, rating and people, apart from what a photo shows.

"Anna on the beach, summer 2024" has two conditions that are true or not, and one idea
that fits more or less. No model is needed for the first, and none gets the name. As words
can be misread, the user sees each condition and can take it back.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable, Collection, Iterable, Sequence
from datetime import date, datetime, timedelta
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import ColumnElement, Text, and_, func, or_, select

from .. import models
from .photo_index import PHOTO_DATE, normalize, search_form
from .photo_source import NOT_PHONE, PHONE, source_condition
from .photo_suggestions import stars_condition
from .subjects import photos_with


class Condition(NamedTuple):
    #: For taking it back: "date", "stars", "phone" or "who:" with
    #: the name.
    id: str
    label: str
    applies: ColumnElement[bool]


class Asked(NamedTuple):
    #: What is left for the search by meaning. Empty if the conditions say it all.
    idea: str
    conditions: list[Condition]


class Period(NamedTuple):
    #: The first day, and the day after the last. ``None`` is open.
    start: date | None
    end: date | None


_MONTH_NAMES = (
    "january|januar|jänner|jan",
    "february|februar|feb",
    "march|märz|maerz|mar",
    "april|apr",
    "may|mai",
    "june|juni|jun",
    "july|juli|jul",
    "august|aug",
    "september|sept|sep",
    "october|oktober|oct|okt",
    "november|nov",
    "december|dezember|dec|dez",
)
#: The month each begins with, in the north.
_SEASON_NAMES = {
    3: "spring|frühling|frühjahr",
    6: "summer|sommer",
    9: "autumn|fall|herbst",
    12: "winter",
}
_UNITS = {
    "day": "days?|tage?n?",
    "week": "weeks?|wochen?",
    "month": "months?|monate?n?|monats",
    "year": "years?|jahre?n?|jahres",
}
_MONTH = f"(?:{'|'.join(_MONTH_NAMES)})"
_SEASON = f"(?:{'|'.join(_SEASON_NAMES.values())})"
_UNIT = f"(?:{'|'.join(_UNITS.values())})"
_YEAR = r"(?:19|20)\d\d"
_LAST = r"(?:last|past|previous|letzte[mnrs]?|vergangene[mnrs]?|vorige[mnrs]?)"
_THIS = r"(?:this|diese[mnrs]?)"
#: Words that belong to a date and mean nothing without it.
_BEFORE_DATE = (
    r"(?:(?:taken|shot|aufgenommen|gemacht)\s+)?"
    r"(?:(?:in|on|from|of|during|im|am|aus|vom|von|während)\s+)?"
    r"(?:(?:the|den|dem|der|des)\s+)?"
)
_SIDES = {
    "before": "before|vor",
    "since": "since|seit|ab",
    "after": "after|nach",
    "until": "until|till|bis",
}


def _month_of(name: str) -> int:
    return next(
        number
        for number, names in enumerate(_MONTH_NAMES, 1)
        if name.lower() in names.split("|")
    )


def _month(year: int, month: int, count: int = 1) -> Period:
    """So many months from this one on. The month may be more than 12."""
    first, last = year * 12 + month - 1, year * 12 + month - 1 + count
    return Period(
        date(first // 12, first % 12 + 1, 1), date(last // 12, last % 12 + 1, 1)
    )


def _season(name: str, year: int) -> Period:
    first = next(m for m, names in _SEASON_NAMES.items() if name in names.split("|"))
    return _month(year, first, 3)


def _day(year: str, month: str | int, day: str) -> Period:
    first = date(int(year), int(month), int(day))
    return Period(first, first + timedelta(days=1))


def _unit_of(word: str) -> str:
    return next(
        unit for unit, names in _UNITS.items() if re.fullmatch(names, word, re.I)
    )


def _around(unit: str, today: date, back: int) -> Period:
    """The day, week, month or year so many before the current one."""
    if unit == "day":
        first = today - timedelta(days=back)
        return Period(first, first + timedelta(days=1))
    if unit == "week":
        first = today - timedelta(days=today.weekday() + 7 * back)
        return Period(first, first + timedelta(days=7))
    if unit == "month":
        return _month(today.year, today.month - back)
    return _month(today.year - back, 1, 12)


def _last_season(name: str, today: date, last: bool) -> Period:
    """The one of this year, or the last that is over."""
    if not last:
        # A winter belongs to two years. In January, it began in the last.
        year = today.year - (today.month < 3 and name == "winter")
        return _season(name, year)
    year = today.year
    while (_season(name, year).end or today) > today:
        year -= 1
    return _season(name, year)


def _last_few(count: int, unit: str, today: date) -> Period:
    end = today + timedelta(days=1)
    if unit in ("day", "week"):
        days = count * (7 if unit == "week" else 1)
        return Period(end - timedelta(days=days), end)
    months = count * (12 if unit == "year" else 1)
    first = _month(today.year, today.month - months).start
    assert first is not None
    # The 31st is not in every month.
    return Period(first + timedelta(days=min(today.day, 28) - 1), end)


_Read = Callable[[re.Match[str], date], Period]


#: Each way to write a period, the most precise first.
_PERIODS: list[tuple[str, _Read]] = [
    (r"(\d{4})-(\d\d?)-(\d\d?)", lambda m, _: _day(m[1], m[2], m[3])),
    (r"(\d\d?)\.\s?(\d\d?)\.\s?(\d{4})", lambda m, _: _day(m[3], m[2], m[1])),
    (
        rf"(\d\d?)(?:\.|st|nd|rd|th)?\s+({_MONTH})\.?,?\s+({_YEAR})",
        lambda m, _: _day(m[3], _month_of(m[2]), m[1]),
    ),
    (
        rf"({_MONTH})\.?\s+(\d\d?)(?:st|nd|rd|th)?,?\s+({_YEAR})",
        lambda m, _: _day(m[3], _month_of(m[1]), m[2]),
    ),
    (
        rf"({_MONTH})\.?\s+({_YEAR})",
        lambda m, _: _month(int(m[2]), _month_of(m[1])),
    ),
    (rf"({_SEASON})\s+({_YEAR})", lambda m, _: _season(m[1].lower(), int(m[2]))),
    (
        rf"({_YEAR})\s*(?:-|–|to|until|and|bis|und)\s*({_YEAR})",
        lambda m, _: Period(_month(int(m[1]), 1).start, _month(int(m[2]), 1, 12).end),
    ),
    (
        rf"(?:year|jahr|jahre)?\s*({_YEAR})(?!\s*(?:mm|px|km|m|x)\b)",
        lambda m, _: _month(int(m[1]), 1, 12),
    ),
    (
        rf"({_LAST}|{_THIS})\s+({_SEASON})",
        lambda m, today: _last_season(
            m[2].lower(), today, not re.fullmatch(_THIS, m[1], re.I)
        ),
    ),
    (
        rf"{_LAST}\s+(\d\d?)\s+({_UNIT})",
        lambda m, today: _last_few(int(m[1]), _unit_of(m[2]), today),
    ),
    (
        rf"({_LAST}|{_THIS})\s+({_UNIT})",
        lambda m, today: _around(
            _unit_of(m[2]), today, 0 if re.fullmatch(_THIS, m[1], re.I) else 1
        ),
    ),
    (
        rf"(\d\d?)\s+({_UNIT})\s+ago",
        lambda m, today: _around(_unit_of(m[2]), today, int(m[1])),
    ),
    (
        rf"vor\s+(\d\d?)\s+({_UNIT})",
        lambda m, today: _around(_unit_of(m[2]), today, int(m[1])),
    ),
    (r"today|heute", lambda _, today: _around("day", today, 0)),
    (r"yesterday|gestern", lambda _, today: _around("day", today, 1)),
    (r"vorgestern", lambda _, today: _around("day", today, 2)),
]
_WITH_SIDE = [
    (
        re.compile(
            rf"(?<![\w./-])(?:(?P<side>{'|'.join(_SIDES.values())})\s+(?:the\s+|dem\s+)?"
            rf"|(?:between|zwischen)\s+|{_BEFORE_DATE})(?:{pattern})(?!\w)",
            re.I,
        ),
        re.compile(pattern, re.I),
        read,
    )
    for pattern, read in _PERIODS
]
#: Without a year, "may" and "march" are often something else.
_MONTH_ALONE = re.compile(rf"(?<!\w)(?:in|im|from|vom)\s+({_MONTH})(?!\w)", re.I)

_STARS = re.compile(
    r"(?<!\w)(?:(?:rated|with|at least|mindestens|mit|ab|min\.?|bewertet)\s+)*"
    r"([1-5]) ?(?:\+ ?)?(?:(?:or more|oder mehr) ?)?(?:- ?)?(?:stars?|sternen?)(?!\w)"
    r"(?:\s+(?:or more|or better|and up|oder mehr|oder besser|und mehr)(?!\w))?",
    re.I,
)
#: Only what cannot mean photos that show a phone, such as "woman with phone".
_FROM_PHONE = re.compile(
    r"(?<!\w)(?P<none>(?:no|not|without|ohne|keine?)\s+)?"
    r"(?:handy-?(?:fotos?|bild(?:ern?)?)"
    r"|(?:smart)?phone (?:photos?|pictures?|pics?)"
    r"|(?:photos?|pictures?|pics?|fotos?|bild(?:ern?)?) (?:from|vom|von) "
    r"(?:(?:the|my|dem|meinem) )?(?:(?:smart)?phone|handy))(?!\w)",
    re.I,
)
#: One word alone could be meant for what is in a photo.
_SCREENSHOTS = re.compile(
    r"(?<!\w)(?<!no )(?<!not )(?<!without )(?<!ohne )(?<!keine )"
    r"(?:screenshots|bildschirmfotos)(?!\w)",
    re.I,
)
#: Words that ask for photos, but not for what is in them.
_EMPTY_WORDS = frozenset(
    """a all alle aller am an and at auf aus bild bilder bitte by das dem den der die
    find finde foto fotos from gib i im image images in ist me mein meine meinen mir mit
    my of on photo photos picture pictures pics please search shot shots show such suche
    taken that the to und were with von vom was welche where wo zeig zeige""".split()
)
#: Left over at the end once a condition is gone.
_DANGLING = re.compile(
    r"(?:\s+(?:and|at|aus|from|im|in|mit|of|on|und|vom|von|with))+$", re.I
)


def _label_of(period: Period) -> str:
    def day(value: date) -> str:
        return f"{value.day} {value:%b %Y}"

    start, end = period
    if start and end:
        last = end - timedelta(days=1)
        if start.day == end.day == 1:
            if start.month == end.month == 1:
                same = start.year == last.year
                return str(start.year) if same else f"{start.year} – {last.year}"
            if (start.year, start.month) == (last.year, last.month):
                return f"{start:%B %Y}"
            return f"{start:%b %Y} – {last:%b %Y}"
        return day(start) if start == last else f"{day(start)} – {day(last)}"
    limit = start or end
    assert limit is not None
    new_year = limit.month == limit.day == 1
    when = str(limit.year) if new_year else day(limit)
    return f"From {when}" if start else f"Before {when}"


def _between(period: Period) -> ColumnElement[bool]:
    def midnight(value: date) -> datetime:
        return datetime(value.year, value.month, value.day)

    parts = []
    if period.start:
        parts.append(PHOTO_DATE >= midnight(period.start))
    if period.end:
        parts.append(PHOTO_DATE < midnight(period.end))
    return and_(*parts)


def _limited(period: Period, side: str | None) -> Period:
    for name, words in _SIDES.items():
        if side and side.lower() in words.split("|"):
            return {
                "before": Period(None, period.start),
                "since": Period(period.start, None),
                "after": Period(period.end, None),
                "until": Period(None, period.end),
            }[name]
    return period


def _read_date(text: str, today: date) -> tuple[Condition, tuple[int, int]] | None:
    for whole, inner, read in _WITH_SIDE:
        for match in whole.finditer(text):
            found = inner.search(text, match.start(), match.end())
            # "ab" and "vor" are at the start of the match, the period at its end.
            while found and found.end() < match.end():
                found = inner.search(text, found.start() + 1, match.end())
            if not found:
                continue
            try:
                period = _limited(read(found, today), match["side"])
            except (ValueError, OverflowError):
                # Such as the 31st of February.
                continue
            if period == Period(None, None):
                continue
            condition = Condition("date", _label_of(period), _between(period))
            return condition, match.span()
    if match := _MONTH_ALONE.search(text):
        month = _month_of(match[1])
        applies = func.extract("month", PHOTO_DATE) == month
        label = f"{date(2000, month, 1):%B}"
        return Condition("date", label, applies), match.span()
    return None


def _has_stars(user_id: UUID, minimum: int) -> ColumnElement[bool]:
    asset, link, state = models.Asset, models.ProjectAsset, models.MetadataState
    rated = (
        select(asset.id)
        .outerjoin(link, and_(link.asset_id == asset.id, link.removed_at.is_(None)))
        .outerjoin(state, state.link_id == link.id)
        .where(asset.user_id == user_id, stars_condition(user_id, minimum))
    )
    return asset.id.in_(rated)


def _shows(user_id: UUID, name: str, ids: Sequence[UUID]) -> ColumnElement[bool]:
    # The type makes "+" join texts and not add numbers.
    terms = func.replace(models.Asset.search_terms, "\n", " ", type_=Text)
    return or_(
        photos_with(models.PhotoThing.subject_id.in_(ids), user_id),
        # Somebody may have written the name, where no face can be seen.
        (" " + terms + " ").contains(f" {search_form(name)} ", autoescape=True),
    )


def read(
    question: str,
    *,
    user_id: UUID,
    today: date,
    names: Iterable[tuple[UUID, str]] = (),
    without: Collection[str] = (),
) -> Asked:
    """Conditions in English or German. `without` has those the user took back."""
    # An umlaut may come as two characters. Single spaces keep the patterns fast: with
    # many in a row, some of them would try every way to divide them.
    text = " ".join(unicodedata.normalize("NFC", question).split())
    conditions: list[Condition] = []

    def cut(span: tuple[int, int]) -> str:
        return " ".join(f"{text[:span[0]]} {text[span[1]:]}".split())

    known: dict[str, tuple[str, list[UUID]]] = {}
    for id_, name in names:
        known.setdefault(normalize(name), (name, []))[1].append(id_)
    # Longer ones first, as "Anna Maria" is not "Anna".
    for key, (name, ids) in sorted(known.items(), key=lambda entry: -len(entry[0])):
        found = len(key) > 1 and re.search(
            rf"(?<!\w)(?:(?:with|mit|of|von)\s+)?{re.escape(name)}(?:['’]?s)?(?!\w)",
            text,
            re.I,
        )
        if found and f"who:{key}" not in without:
            applies = _shows(user_id, name, ids)
            conditions.append(Condition(f"who:{key}", name, applies))
            text = cut(found.span())
    if "stars" not in without and (found := _STARS.search(text)):
        minimum = int(found[1])
        label = "5 stars" if minimum == 5 else f"{minimum} stars or more"
        label = "1 star or more" if minimum == 1 else label
        conditions.append(Condition("stars", label, _has_stars(user_id, minimum)))
        text = cut(found.span())
    if "phone" not in without and (found := _FROM_PHONE.search(text)):
        left_out = bool(found["none"])
        label = "Without phone photos" if left_out else "Phone photos"
        applies = source_condition(NOT_PHONE if left_out else PHONE)
        conditions.append(Condition("phone", label, applies))
        text = cut(found.span())
    elif "phone" not in without and (found := _SCREENSHOTS.search(text)):
        applies = source_condition("phone:screenshot")
        conditions.append(Condition("phone", "Screenshots", applies))
        text = cut(found.span())
    if "date" not in without and (dated := _read_date(text, today)):
        conditions.append(dated[0])
        text = cut(dated[1])
    if not conditions:
        return Asked(question, [])
    words = re.findall(r"\w+", text.lower())
    if all(word in _EMPTY_WORDS for word in words):
        return Asked("", conditions)
    idea = _DANGLING.sub("", " ".join(text.split()).strip(" ,.;:"))
    return Asked(re.sub(r"\s+([,.])", r"\1", idea).strip(" ,.;:"), conditions)
