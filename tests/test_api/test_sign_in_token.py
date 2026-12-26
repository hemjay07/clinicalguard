"""Sign-in tokens checked against a key server on this machine."""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm

from clinicalguard.auth import supabase

KEY = ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def fetches(monkeypatch):
    """Serves the public half of KEY as "k1" and lists every fetch of it."""
    seen = []
    keys = json.dumps({"keys": [{**json.loads(ECAlgorithm.to_jwk(KEY.public_key())), "kid": "k1", "alg": "ES256"}]})

    class Keys(BaseHTTPRequestHandler):
        def do_GET(self):
            seen.append(self.path)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(keys.encode())

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Keys)
    threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
    monkeypatch.setattr(supabase.settings, "supabase_url", f"http://127.0.0.1:{server.server_port}")
    supabase._jwks_client.cache_clear()
    yield seen
    supabase._jwks_client.cache_clear()
    server.shutdown()
    server.server_close()


def token(key=KEY, kid="k1", **claims):
    body = {"sub": "u1", "aud": "authenticated", "exp": time.time() + 60, **claims}
    return jwt.encode(body, key, algorithm="ES256", headers={"kid": kid})


def test_a_real_token_is_accepted(fetches):
    assert supabase.verify_supabase_token(token())["sub"] == "u1"


@pytest.mark.parametrize("bad", [
    {"exp": time.time() - 60},
    {"aud": "someone-else"},
    {"key": ec.generate_private_key(ec.SECP256R1())},
    {"kid": "unknown"},
])
def test_a_bad_token_is_refused(fetches, bad):
    with pytest.raises(supabase.TokenError):
        supabase.verify_supabase_token(token(**bad))


def test_made_up_tokens_do_not_fetch_the_keys_each_time(fetches):
    supabase.verify_supabase_token(token())
    for i in range(20):
        with pytest.raises(supabase.TokenError):
            supabase.verify_supabase_token(token(kid=f"made-up-{i}"))
    assert len(fetches) <= 2
    assert supabase.verify_supabase_token(token())["sub"] == "u1"
