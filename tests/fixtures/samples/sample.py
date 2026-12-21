"""Module docstring."""
import os
import os.path as osp
from .sibling import helper, other as o
from . import pkg
from ..up import *
from typing import List


def top(a, b: int = 1, *args, c, **kwargs):
    """Top-level function.

    More detail.
    """
    return a


@decorator
async def fetch(url: str) -> str:
    return url


class Service(Base):
    """A service."""

    def __init__(self, name):
        self.name = name

    @property
    def label(self):
        return self.name

    def _private(self, *, flag=False):
        pass

    @staticmethod
    def make(cls_arg): pass


def _helper():
    pass
