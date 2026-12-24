"""Live Map Sync — modular passive screen-capture tracking package for Genshin Impact.

Submodules avoid importing OpenCV / Windows APIs at package import time so that
pure-Python utilities (logging, HTTP API) remain runnable in headless CI environments.
"""

from __future__ import annotations

__version__ = "1.1.0"
