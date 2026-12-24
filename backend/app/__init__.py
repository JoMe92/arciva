import os

from .native_module import ensure_matching_build

# Before anything else, because other modules use arciva_imaging while they are loaded.
if os.environ.get("ARCIVA_NATIVE_CHECKED") != "1":
    ensure_matching_build()
