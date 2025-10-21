"""Unified JSON response helpers."""
from __future__ import annotations
from flask import jsonify
from typing import Any, Optional

def success(data: Optional[dict[str, Any]] = None, **extra):  # data merged with extra
    payload = { 'ok': True }
    if data:
        payload.update(data)
    if extra:
        payload.update(extra)
    return jsonify(payload)

def error(message: str, status: int = 400, **extra):
    payload = { 'ok': False, 'error': message }
    if extra:
        payload.update(extra)
    return jsonify(payload), status

__all__ = ['success', 'error']
