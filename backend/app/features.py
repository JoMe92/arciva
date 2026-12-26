"""What this server can do, for apps that are newer than it.

A name is added with the first version that can do it, and never removed. An app that
does not find it, or gets no answer at all from an older server, hides what needs it.
"""

FEATURES: tuple[str, ...] = ()
