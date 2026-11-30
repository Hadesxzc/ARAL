"""ARAL backend entry point:  uvicorn main:app --port 8080  (from backend/)"""
import logging
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).with_name(".env"))
except ImportError:
    pass

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")

from aral.api import app  # noqa: E402,F401
