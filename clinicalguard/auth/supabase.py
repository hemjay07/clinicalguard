"""Supabase Auth token verification (ADR-031, replaces ADR-030).

The frontend signs in through Supabase (Google OAuth primary) and sends the
resulting access token as a Bearer header. We verify it against the project's
public JWKS — asymmetric ES256 keys, so the backend holds no signing secret.
Identity is whatever the verified token says; nothing client-supplied is
trusted.
"""

import http.client
import json
from functools import lru_cache

import jwt
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientConnectionError

from clinicalguard.config import settings


@lru_cache(maxsize=1)
def _jwks_client() -> PyJWKClient:
    # PyJWKClient caches fetched keys; one instance for the process.
    return PyJWKClient(f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json")


class TokenError(Exception):
    pass


class KeysUnavailable(Exception):
    """Supabase's public keys could not be fetched, so the token could be
    neither accepted nor rejected. Distinct from TokenError: a doctor whose
    session is fine must not be shown the sign-in form because the key server
    was unreachable for a moment."""


def verify_supabase_token(token: str) -> dict:
    """Return the verified claims of a Supabase access token, or raise
    TokenError (the token is bad) / KeysUnavailable (we cannot tell)."""
    try:
        try:
            signing_key = _jwks_client().get_signing_key_from_jwt(token)
        except (
            PyJWKClientConnectionError,
            OSError,
            http.client.HTTPException,
            json.JSONDecodeError,
        ) as e:
            # Unreachable, timing out, or answering with something that is not
            # the key set. PyJWT wraps only some of these, hence the spread.
            raise KeysUnavailable(str(e)) from e
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            options={"require": ["exp", "sub"]},
        )
    except KeysUnavailable:
        raise
    except Exception as e:  # expired, bad signature, wrong audience, no kid…
        raise TokenError(str(e)) from e
