"""The gallery host: shows published galleries to visitors, and nothing else.

It runs on its own, also on a rented computer, and must never import from `backend.app`:
nothing of the library, its accounts or its secrets may be needed here. See
openspec/changes/client-galleries.
"""
