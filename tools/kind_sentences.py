"""Writes what the sentences of `photo_kinds.py` look like into `backend/app/data`.

So the server needs no second model to tell documents from photos. Run it again after a
change of the sentences or of the model of the look:

    python tools/kind_sentences.py

It loads the model for words once, about 280 MB.
"""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))

from backend.app.services import photo_kinds, recognition_models  # noqa: E402


def main() -> None:
    recognition_models.load_word_files()
    rows = {
        kind: np.array(
            [recognition_models.describe_words(text) for text in sentences], np.float16
        )
        for kind, sentences in photo_kinds.SENTENCES.items()
    }
    written = [text for texts in photo_kinds.SENTENCES.values() for text in texts]
    np.savez_compressed(
        photo_kinds.SENTENCES_FILE,
        model=np.array(recognition_models.LOOK_MODEL),
        sentences=np.array(written),
        **rows,
    )


if __name__ == "__main__":
    main()
