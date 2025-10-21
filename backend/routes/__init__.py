from flask import Blueprint

# Revert to no global url_prefix; legacy endpoints remain unchanged.
api_bp = Blueprint('api', __name__)

# Submodules import to register routes
from . import auth, friends, groups, messages, records, invites, work_records, meta, profile, music  # noqa: F401

__all__ = ['api_bp']
