"""What a question says about date, rating and people."""

import time
import uuid
from datetime import date

import pytest

from backend.app.services import search_conditions

USER_ID = uuid.uuid4()
ANNA = uuid.uuid4()
#: A Wednesday.
TODAY = date(2026, 7, 15)


def _read(question, *, today=TODAY, **options):
    asked = search_conditions.read(question, user_id=USER_ID, today=today, **options)
    return asked.idea, [condition.label for condition in asked.conditions]


@pytest.mark.parametrize(
    "question, idea, labels",
    [
        ("beach in summer 2024", "beach", ["Jun 2024 – Aug 2024"]),
        ("Strand im Sommer 2024", "Strand", ["Jun 2024 – Aug 2024"]),
        ("mountains, winter 2024", "mountains", ["Dec 2024 – Feb 2025"]),
        ("Hund vom März 2023", "Hund", ["March 2023"]),
        ("fog in may", "fog", ["May"]),
        ("Nebel am 24.12.2023", "Nebel", ["24 Dec 2023"]),
        ("fog on December 24, 2023", "fog", ["24 Dec 2023"]),
        ("fog 2023-12-24", "fog", ["24 Dec 2023"]),
        ("ships before 2020", "ships", ["Before 2020"]),
        ("Schiffe vor 2020", "Schiffe", ["Before 2020"]),
        ("Schiffe seit Juni 2020", "Schiffe", ["From 1 Jun 2020"]),
        ("Schiffe nach 2020", "Schiffe", ["From 2021"]),
        ("Schiffe bis 2020", "Schiffe", ["Before 2021"]),
        ("ships from 2019 to 2021", "ships", ["2019 – 2021"]),
        ("Schiffe zwischen 2019 und 2021", "Schiffe", ["2019 – 2021"]),
        ("Hund gestern", "Hund", ["14 Jul 2026"]),
        ("dog last week", "dog", ["6 Jul 2026 – 12 Jul 2026"]),
        ("Hund letzten Monat", "Hund", ["June 2026"]),
        ("Hund diesen Monat", "Hund", ["July 2026"]),
        ("dog last year", "dog", ["2025"]),
        ("dog 3 years ago", "dog", ["2023"]),
        ("Hund vor 3 Jahren", "Hund", ["2023"]),
        ("dog in the last 7 days", "dog", ["9 Jul 2026 – 15 Jul 2026"]),
        # The one of this year is not over.
        ("dog last summer", "dog", ["Jun 2025 – Aug 2025"]),
        ("Hund diesen Sommer", "Hund", ["Jun 2026 – Aug 2026"]),
        ("sunset with 4 stars", "sunset", ["4 stars or more"]),
        ("Sonnenuntergang mit 5 Sternen", "Sonnenuntergang", ["5 stars"]),
        ("mindestens 3 Sterne, Hund 2024", "Hund", ["3 stars or more", "2024"]),
        ("Handyfotos vom Strand 2024", "vom Strand", ["Phone photos", "2024"]),
        ("beach, photos from my phone", "beach", ["Phone photos"]),
        ("Strand ohne Handybilder", "Strand", ["Without phone photos"]),
        ("Fahrplan, Screenshots 2024", "Fahrplan", ["Screenshots", "2024"]),
        ("code ohne Screenshots", "code ohne Screenshots", []),
        # These show a phone.
        ("woman with phone", "woman with phone", []),
        ("Mann mit Handy", "Mann mit Handy", []),
        # Nothing is left to look for.
        ("phone photos", "", ["Phone photos"]),
        ("photos from June 2024", "", ["June 2024"]),
        ("zeig mir alle Bilder vom letzten Jahr", "", ["2025"]),
    ],
)
def test_conditions_are_read(question, idea, labels):
    assert _read(question) == (idea, labels)


@pytest.mark.parametrize(
    "question",
    [
        "people march in the street",
        "Winterlandschaft",
        "winter landscape",
        "a flower that may be a rose",
        "stars in the night sky",
        "Auto vor dem Haus",
        "number 12345",
        "31.02.2024",
        "summer dress",
    ],
)
def test_what_is_no_condition_stays(question):
    assert _read(question) == (question, [])


def test_names_are_not_part_of_the_idea():
    names = [(ANNA, "Anna"), (uuid.uuid4(), "Anna Maria")]

    assert _read("anna am Strand", names=names) == ("am Strand", ["Anna"])
    assert _read("Strand mit Anna Maria", names=names) == ("Strand", ["Anna Maria"])
    assert _read("Annas Hund", names=names) == ("Hund", ["Anna"])
    assert _read("Hannah am Strand", names=names) == ("Hannah am Strand", [])


def test_a_condition_can_be_taken_back():
    names = [(ANNA, "Anna")]
    question = "Anna, 2024, 5 stars"

    assert _read(question, names=names, without=["date"])[1] == ["Anna", "5 stars"]
    assert _read(question, names=names, without=["who:anna", "stars"])[1] == ["2024"]


def test_winter_in_january_began_last_year():
    january = date(2026, 1, 10)

    assert _read("this winter", today=january)[1] == ["Dec 2025 – Feb 2026"]
    assert _read("last winter", today=january)[1] == ["Dec 2024 – Feb 2025"]


@pytest.mark.parametrize(
    "question", ["1" + " " * 20_000 + "x", "rated" + "\t" * 20_000 + "x", "1 " * 2_000]
)
def test_strange_questions_do_not_stop_the_server(question):
    started = time.perf_counter()
    _read(question)
    # The first one took more than a minute with a tenth of the spaces.
    assert time.perf_counter() - started < 10


@pytest.mark.parametrize("stars", ["4 stars", "4+ stars", "4 + stars", "4-star", "4*"])
def test_ways_to_write_stars(stars):
    expected = [] if stars == "4*" else ["4 stars or more"]
    assert _read(f"sunset {stars}")[1] == expected
