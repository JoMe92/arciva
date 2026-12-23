from .native_module import ensure_matching_build

# Before anything else, because other modules use arciva_imaging while they are loaded.
ensure_matching_build()
