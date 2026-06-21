"""CloudHash Simulator backend regression tests."""
import os
import time
import requests
import pytest

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://cloudminer-btc-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"


@pytest.fixture(scope="module")
def user_ctx():
    ts = int(time.time())
    email = f"TEST_miner+{ts}@example.com"
    pw = "secret123"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": pw, "name": "TestMiner"})
    assert r.status_code == 201, r.text
    token = r.json()["access_token"]
    return {"email": email, "password": pw, "token": token,
            "headers": {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}}


# ----- Auth -----
def test_root():
    r = requests.get(f"{API}/")
    assert r.status_code == 200
    assert "disclaimer" in r.json()


def test_register_duplicate(user_ctx):
    r = requests.post(f"{API}/auth/register", json={"email": user_ctx["email"], "password": "secret123"})
    assert r.status_code == 400


def test_login_success(user_ctx):
    r = requests.post(f"{API}/auth/login", json={"email": user_ctx["email"], "password": user_ctx["password"]})
    assert r.status_code == 200
    assert "access_token" in r.json()


def test_login_wrong_password(user_ctx):
    r = requests.post(f"{API}/auth/login", json={"email": user_ctx["email"], "password": "wrong"})
    assert r.status_code == 401


def test_me(user_ctx):
    r = requests.get(f"{API}/auth/me", headers=user_ctx["headers"])
    assert r.status_code == 200
    d = r.json()
    assert d["email"] == user_ctx["email"]
    assert d["btc_balance"] == 0.0
    assert d["active_contract"] is None
    assert d["referral_code"]


def test_me_unauth():
    r = requests.get(f"{API}/auth/me")
    assert r.status_code == 401


# ----- Contracts -----
def test_contracts_list():
    r = requests.get(f"{API}/contracts")
    assert r.status_code == 200
    items = r.json()
    ids = {c["id"] for c in items}
    assert {"starter", "pro", "elite", "titan"}.issubset(ids)
    assert len(items) == 4


def test_start_invalid_contract(user_ctx):
    r = requests.post(f"{API}/contracts/nope/start", headers=user_ctx["headers"])
    assert r.status_code == 404


def test_start_starter_and_verify(user_ctx):
    r = requests.post(f"{API}/contracts/starter/start", headers=user_ctx["headers"])
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["active_contract"] == "starter"
    assert d["hash_rate_ghs"] == 50.0
    # Verify via /me
    r2 = requests.get(f"{API}/auth/me", headers=user_ctx["headers"])
    assert r2.status_code == 200
    assert r2.json()["active_contract"] == "starter"


# ----- Mining / Tx -----
def test_claim_and_transactions(user_ctx):
    time.sleep(2)  # accrue some seconds
    r = requests.post(f"{API}/mining/claim", headers=user_ctx["headers"])
    assert r.status_code == 200
    d = r.json()
    assert d["btc_balance"] > 0
    assert d["total_earned"] > 0

    r2 = requests.get(f"{API}/transactions", headers=user_ctx["headers"])
    assert r2.status_code == 200
    txs = r2.json()
    types = [t["type"] for t in txs]
    assert "reward" in types
    assert "contract_purchase" in types
    # newest first
    if len(txs) >= 2:
        assert txs[0]["created_at"] >= txs[1]["created_at"]


# ----- BTC price -----
def test_btc_price():
    r = requests.get(f"{API}/price/btc")
    assert r.status_code == 200
    d = r.json()
    assert "usd" in d and d["usd"] > 0
    assert "change_24h" in d


def test_btc_price_cache():
    r1 = requests.get(f"{API}/price/btc").json()
    r2 = requests.get(f"{API}/price/btc").json()
    assert r1["fetched_at"] == r2["fetched_at"]  # cache hit
