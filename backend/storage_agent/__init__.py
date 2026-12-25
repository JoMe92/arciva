"""The storage at home, for an Arciva that runs somewhere else.

It has the originals, so it does not trust the server: whoever takes over the server must
not be able to destroy them. It only does what `orders.py` allows, only in one folder,
and never replaces or deletes a photo because it was told to.
"""
