from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, Request
from fastapi.security import OAuth2PasswordBearer
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
from passlib.context import CryptContext
from jose import jwt, JWTError
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional, Dict
import os, uuid, logging, httpx, hmac, hashlib

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# ---------- Config ----------
MONGO_URL = os.environ['MONGO_URL']
DB_NAME = os.environ['DB_NAME']
JWT_SECRET = os.environ['JWT_SECRET_KEY']
JWT_ALG = os.environ.get('JWT_ALGORITHM', 'HS256')
JWT_EXPIRE_MIN = int(os.environ.get('JWT_ACCESS_TOKEN_EXPIRE_MINUTES', 10080))
RAZORPAY_KEY_ID = os.environ.get('RAZORPAY_KEY_ID', 'placeholder')
RAZORPAY_KEY_SECRET = os.environ.get('RAZORPAY_KEY_SECRET', 'placeholder')
RAZORPAY_ENABLED = not RAZORPAY_KEY_ID.startswith('placeholder')

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]
pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")

app = FastAPI(title="CloudHash Simulator API")
api_router = APIRouter(prefix="/api")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

# ---------- Models ----------
class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: Optional[str] = None
    referral_code: Optional[str] = None

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"

class UserPublic(BaseModel):
    id: str
    email: str
    name: Optional[str] = None
    btc_balance: float
    hash_rate_ghs: float
    permanent_bonus_ghs: float
    active_contract: Optional[str] = None
    contract_expires_at: Optional[str] = None
    total_earned: float
    referral_code: str
    referred_by: Optional[str] = None
    referrals_count: int
    referral_earnings_btc: float
    country: str
    currency: str
    language: str
    created_at: str

class Contract(BaseModel):
    id: str
    name: str
    tier: str
    hash_rate_ghs: float
    duration_days: int
    price_usd: float
    price_inr: float
    daily_btc_roi: float
    description: str

class TransactionPublic(BaseModel):
    id: str
    type: str
    amount_btc: float
    description: str
    created_at: str

class LeaderboardEntry(BaseModel):
    rank: int
    name: str
    country: str
    total_earned: float
    hash_rate_ghs: float

class CountryPref(BaseModel):
    country: str

class LangPref(BaseModel):
    language: str

class WithdrawRequest(BaseModel):
    amount_sats: int = Field(ge=20, le=2500)
    ln_address: str = Field(min_length=1, max_length=200)

class WithdrawResponse(BaseModel):
    invoice: str
    amount_sats: int
    fee_sats: int
    net_sats: int
    expires_in_minutes: int
    tx_id: str

class OrderRequest(BaseModel):
    contract_id: str

class VerifyPayment(BaseModel):
    contract_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str

# ---------- Helpers ----------
def hash_password(p: str) -> str:
    return pwd_ctx.hash(p)

def verify_password(p: str, h: str) -> bool:
    return pwd_ctx.verify(p, h)

def create_token(user_id: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=JWT_EXPIRE_MIN)
    return jwt.encode({"sub": user_id, "exp": expire}, JWT_SECRET, algorithm=JWT_ALG)

async def get_current_user(token: str = Depends(oauth2_scheme)) -> dict:
    exc = HTTPException(status_code=401, detail="Invalid credentials", headers={"WWW-Authenticate": "Bearer"})
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        uid = payload.get("sub")
        if not uid:
            raise exc
    except JWTError:
        raise exc
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    if not user:
        raise exc
    return user

def effective_hash_rate(user: dict) -> float:
    base = 0.0
    if user.get("active_contract"):
        c = CONTRACT_MAP.get(user["active_contract"])
        if c:
            base = c.hash_rate_ghs
    return base + user.get("permanent_bonus_ghs", 0.0)

def to_public_user(u: dict) -> UserPublic:
    return UserPublic(
        id=u["id"],
        email=u["email"],
        name=u.get("name"),
        btc_balance=u.get("btc_balance", 0.0),
        hash_rate_ghs=effective_hash_rate(u),
        permanent_bonus_ghs=u.get("permanent_bonus_ghs", 0.0),
        active_contract=u.get("active_contract"),
        contract_expires_at=u.get("contract_expires_at"),
        total_earned=u.get("total_earned", 0.0),
        referral_code=u.get("referral_code", ""),
        referred_by=u.get("referred_by"),
        referrals_count=u.get("referrals_count", 0),
        referral_earnings_btc=u.get("referral_earnings_btc", 0.0),
        country=u.get("country", "US"),
        currency=u.get("currency", "USD"),
        language=u.get("language", "en"),
        created_at=u.get("created_at", ""),
    )

# ---------- Contracts ----------
CONTRACTS: List[Contract] = [
    Contract(id="starter", name="Starter Rig", tier="Basic", hash_rate_ghs=50.0, duration_days=30,
             price_usd=0.0, price_inr=0.0, daily_btc_roi=0.00002,
             description="Free trial rig. 50 GH/s simulated hash power for 30 days."),
    Contract(id="pro", name="Pro Miner S19", tier="Pro", hash_rate_ghs=500.0, duration_days=90,
             price_usd=49.0, price_inr=3999.0, daily_btc_roi=0.0002,
             description="Industrial-grade simulated rig. 500 GH/s for 90 days."),
    Contract(id="elite", name="Elite Farm", tier="Elite", hash_rate_ghs=2500.0, duration_days=180,
             price_usd=199.0, price_inr=15999.0, daily_btc_roi=0.001,
             description="Full data-center simulation. 2.5 TH/s sustained for 6 months."),
    Contract(id="titan", name="Titan Whale", tier="Titan", hash_rate_ghs=10000.0, duration_days=365,
             price_usd=799.0, price_inr=64999.0, daily_btc_roi=0.004,
             description="The whale tier — 10 TH/s for one year. Maximum simulated yield."),
]
CONTRACT_MAP: Dict[str, Contract] = {c.id: c for c in CONTRACTS}

# ---------- Country detection ----------
def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else ""

async def detect_country(ip: str) -> str:
    if not ip or ip.startswith(("127.", "10.", "192.168.", "172.")):
        return "US"
    try:
        async with httpx.AsyncClient(timeout=4.0) as cli:
            r = await cli.get(f"https://ipapi.co/{ip}/country/")
            code = r.text.strip().upper()
            if len(code) == 2 and code.isalpha():
                return code
    except Exception as e:
        logging.warning(f"country detect failed: {e}")
    return "US"

def currency_for_country(code: str) -> str:
    return "INR" if code == "IN" else "USD"

# ---------- Routes ----------
@api_router.get("/")
async def root():
    return {"message": "CloudHash Simulator API", "disclaimer": "Educational simulation. No real Bitcoin is mined."}

@api_router.post("/auth/register", response_model=TokenResponse, status_code=201)
async def register(payload: UserCreate, request: Request):
    existing = await db.users.find_one({"email": payload.email})
    if existing:
        raise HTTPException(400, "Email already registered")

    uid = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()

    # Detect country/currency
    ip = _client_ip(request)
    country = await detect_country(ip)
    currency = currency_for_country(country)

    # Process referral code
    referred_by_user = None
    if payload.referral_code:
        rc = payload.referral_code.strip().upper()
        ref_user = await db.users.find_one({"referral_code": rc}, {"_id": 0})
        if ref_user and ref_user["id"] != uid:
            referred_by_user = ref_user

    user_doc = {
        "id": uid,
        "email": payload.email,
        "name": payload.name or payload.email.split("@")[0],
        "hashed_password": hash_password(payload.password),
        "btc_balance": 0.0,
        "permanent_bonus_ghs": 0.0,
        "active_contract": None,
        "contract_started_at": None,
        "contract_expires_at": None,
        "last_claim_at": now_iso,
        "total_earned": 0.0,
        "referral_code": uid[:8].upper(),
        "referred_by": referred_by_user["id"] if referred_by_user else None,
        "referrals_count": 0,
        "referral_earnings_btc": 0.0,
        "country": country,
        "currency": currency,
        "language": "en",
        "created_at": now_iso,
    }
    await db.users.insert_one(user_doc.copy())

    # Reward the referrer
    if referred_by_user:
        signup_bonus = 0.0000001
        new_total = referred_by_user.get("total_earned", 0.0) + signup_bonus
        new_balance = referred_by_user.get("btc_balance", 0.0) + signup_bonus
        new_ref_earn = referred_by_user.get("referral_earnings_btc", 0.0) + signup_bonus
        await db.users.update_one(
            {"id": referred_by_user["id"]},
            {"$set": {
                "btc_balance": new_balance,
                "total_earned": new_total,
                "referral_earnings_btc": new_ref_earn,
            }, "$inc": {"referrals_count": 1}},
        )
        await db.transactions.insert_one({
            "id": str(uuid.uuid4()),
            "user_id": referred_by_user["id"],
            "type": "referral_signup",
            "amount_btc": signup_bonus,
            "description": f"Referral signup bonus ({user_doc['name']})",
            "created_at": now_iso,
        })

    return TokenResponse(access_token=create_token(uid))

@api_router.post("/auth/login", response_model=TokenResponse)
async def login(payload: UserLogin):
    user = await db.users.find_one({"email": payload.email})
    if not user or not verify_password(payload.password, user["hashed_password"]):
        raise HTTPException(401, "Incorrect email or password")
    return TokenResponse(access_token=create_token(user["id"]))

@api_router.get("/auth/me", response_model=UserPublic)
async def me(user=Depends(get_current_user)):
    user = await _accrue_earnings(user)
    return to_public_user(user)

@api_router.put("/auth/country", response_model=UserPublic)
async def update_country(payload: CountryPref, user=Depends(get_current_user)):
    code = payload.country.strip().upper()
    if len(code) != 2 or not code.isalpha():
        raise HTTPException(400, "Country must be a 2-letter ISO code")
    currency = currency_for_country(code)
    await db.users.update_one({"id": user["id"]}, {"$set": {"country": code, "currency": currency}})
    user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return to_public_user(user)

@api_router.put("/auth/language", response_model=UserPublic)
async def update_language(payload: LangPref, user=Depends(get_current_user)):
    lang = payload.language.strip().lower()
    if lang not in {"en", "hi", "es", "ar", "zh"}:
        raise HTTPException(400, "Unsupported language")
    await db.users.update_one({"id": user["id"]}, {"$set": {"language": lang}})
    user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return to_public_user(user)

@api_router.get("/contracts", response_model=List[Contract])
async def list_contracts():
    return CONTRACTS

@api_router.post("/contracts/{contract_id}/start", response_model=UserPublic)
async def start_contract(contract_id: str, user=Depends(get_current_user)):
    """Free contract activation (Starter). Paid contracts must go through /payments/verify."""
    contract = CONTRACT_MAP.get(contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")
    if contract.price_usd > 0:
        raise HTTPException(402, "This contract requires payment. Use /api/payments/order then verify.")
    user = await _activate_contract(user, contract, paid=False)
    return to_public_user(user)

@api_router.post("/mining/claim", response_model=UserPublic)
async def claim_rewards(user=Depends(get_current_user)):
    user = await _accrue_earnings(user, force_record=True)
    return to_public_user(user)

@api_router.get("/transactions", response_model=List[TransactionPublic])
async def list_transactions(user=Depends(get_current_user)):
    cursor = db.transactions.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(100)
    items = await cursor.to_list(100)
    return [TransactionPublic(
        id=t["id"], type=t["type"], amount_btc=t["amount_btc"],
        description=t["description"], created_at=t["created_at"]
    ) for t in items]

# ---------- Leaderboard ----------
@api_router.get("/leaderboard", response_model=List[LeaderboardEntry])
async def leaderboard(type: str = "earnings", limit: int = 50):
    if type not in {"earnings", "hashrate"}:
        raise HTTPException(400, "type must be 'earnings' or 'hashrate'")

    if type == "earnings":
        cursor = db.users.find({}, {"_id": 0}).sort("total_earned", -1).limit(limit)
        users = await cursor.to_list(limit)
        entries = []
        for i, u in enumerate(users):
            entries.append(LeaderboardEntry(
                rank=i + 1,
                name=u.get("name") or u["email"].split("@")[0],
                country=u.get("country", "US"),
                total_earned=u.get("total_earned", 0.0),
                hash_rate_ghs=effective_hash_rate(u),
            ))
        return entries

    # hashrate: compute effective hash rate in Python (active contract base + permanent bonus)
    cursor = db.users.find({}, {"_id": 0})
    users = await cursor.to_list(10000)
    scored = []
    for u in users:
        hr = effective_hash_rate(u)
        if hr > 0:
            scored.append((hr, u))
    scored.sort(key=lambda x: x[0], reverse=True)
    entries = []
    for i, (hr, u) in enumerate(scored[:limit]):
        entries.append(LeaderboardEntry(
            rank=i + 1,
            name=u.get("name") or u["email"].split("@")[0],
            country=u.get("country", "US"),
            total_earned=u.get("total_earned", 0.0),
            hash_rate_ghs=hr,
        ))
    return entries

@api_router.get("/referrals/list")
async def referrals_list(user=Depends(get_current_user)):
    cursor = db.users.find(
        {"referred_by": user["id"]},
        {"_id": 0, "id": 1, "name": 1, "email": 1, "country": 1, "created_at": 1, "active_contract": 1, "permanent_bonus_ghs": 1},
    ).sort("created_at", -1).limit(100)
    refs = await cursor.to_list(100)
    return [{
        "id": r["id"],
        "name": r.get("name") or r["email"].split("@")[0],
        "country": r.get("country", "US"),
        "joined_at": r.get("created_at"),
        "has_paid_plan": bool(r.get("active_contract")) and r.get("active_contract") != "starter",
    } for r in refs]

# ---------- BTC price ----------
_btc_price_cache = {"usd": 0.0, "fetched_at": 0.0, "change_24h": 0.0}

@api_router.get("/price/btc")
async def btc_price():
    now = datetime.now(timezone.utc).timestamp()
    if now - _btc_price_cache["fetched_at"] < 60 and _btc_price_cache["usd"] > 0:
        return _btc_price_cache
    try:
        async with httpx.AsyncClient(timeout=8.0) as cli:
            r = await cli.get(
                "https://api.coingecko.com/api/v3/simple/price",
                params={"ids": "bitcoin", "vs_currencies": "usd", "include_24hr_change": "true"},
            )
            data = r.json()
            _btc_price_cache["usd"] = float(data["bitcoin"]["usd"])
            _btc_price_cache["change_24h"] = float(data["bitcoin"].get("usd_24h_change", 0.0))
            _btc_price_cache["fetched_at"] = now
    except Exception as e:
        logging.warning(f"btc price fetch failed: {e}")
        if _btc_price_cache["usd"] == 0:
            _btc_price_cache["usd"] = 67000.0
    return _btc_price_cache

# ---------- Withdrawals (Lightning) ----------
@api_router.post("/withdraw", response_model=WithdrawResponse)
async def withdraw(payload: WithdrawRequest, user=Depends(get_current_user)):
    """Simulated Lightning withdrawal. Locks balance immediately, creates a fake LN invoice."""
    user = await _accrue_earnings(user)
    SAT = 0.00000001
    amount_btc = payload.amount_sats * SAT
    if user.get("btc_balance", 0.0) < amount_btc:
        raise HTTPException(400, "Insufficient balance")

    # Fee: random-ish 2–5 sats, deterministic by amount for stability
    fee_sats = max(2, min(5, 2 + (payload.amount_sats % 4)))
    net_sats = payload.amount_sats - fee_sats
    total_deduct_btc = payload.amount_sats * SAT  # User pays fee, receives net

    # Deduct balance
    new_balance = user["btc_balance"] - total_deduct_btc
    await db.users.update_one({"id": user["id"]}, {"$set": {"btc_balance": new_balance}})

    # Build a fake-but-plausible LN invoice (bolt11-ish)
    inv_id = uuid.uuid4().hex
    invoice = f"lnbc{payload.amount_sats}n1p{inv_id[:48]}{inv_id[48:]}"

    tx_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.transactions.insert_one({
        "id": tx_id,
        "user_id": user["id"],
        "type": "withdraw",
        "amount_btc": -total_deduct_btc,
        "description": f"Lightning withdraw {payload.amount_sats} sats → {payload.ln_address[:30]}{'…' if len(payload.ln_address) > 30 else ''} (fee {fee_sats} sats)",
        "created_at": now_iso,
        "ln_invoice": invoice,
        "amount_sats": payload.amount_sats,
        "fee_sats": fee_sats,
        "status": "completed",
    })

    return WithdrawResponse(
        invoice=invoice,
        amount_sats=payload.amount_sats,
        fee_sats=fee_sats,
        net_sats=net_sats,
        expires_in_minutes=60,
        tx_id=tx_id,
    )

@api_router.get("/withdrawals")
async def list_withdrawals(user=Depends(get_current_user)):
    cursor = db.transactions.find({"user_id": user["id"], "type": "withdraw"}, {"_id": 0}).sort("created_at", -1).limit(20)
    items = await cursor.to_list(20)
    return [{
        "id": t["id"],
        "amount_sats": t.get("amount_sats", int(abs(t["amount_btc"]) * 1e8)),
        "fee_sats": t.get("fee_sats", 0),
        "status": t.get("status", "completed"),
        "created_at": t["created_at"],
        "ln_invoice": t.get("ln_invoice", ""),
    } for t in items]

# ---------- Payments (Razorpay stub) ----------
@api_router.get("/payments/status")
async def payment_status():
    return {"enabled": RAZORPAY_ENABLED, "provider": "razorpay", "key_id": RAZORPAY_KEY_ID if RAZORPAY_ENABLED else None}

@api_router.post("/payments/order")
async def create_payment_order(payload: OrderRequest, user=Depends(get_current_user)):
    contract = CONTRACT_MAP.get(payload.contract_id)
    if not contract or contract.price_usd <= 0:
        raise HTTPException(400, "Invalid paid contract")
    if not RAZORPAY_ENABLED:
        raise HTTPException(
            503,
            "Payments are not yet activated. Owner must set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend .env.",
        )
    # Real implementation would call razorpay.Client(...).order.create(...)
    # Stubbed because keys are placeholders.
    amount_paise_or_cents = int((contract.price_inr if user.get("currency") == "INR" else contract.price_usd) * 100)
    currency = user.get("currency", "USD")
    return {
        "order_id": f"order_stub_{uuid.uuid4().hex[:12]}",
        "amount": amount_paise_or_cents,
        "currency": currency,
        "key_id": RAZORPAY_KEY_ID,
        "contract_id": contract.id,
        "name": "CloudHash Simulator",
        "description": f"{contract.name} ({contract.tier})",
    }

@api_router.post("/payments/verify", response_model=UserPublic)
async def verify_payment(payload: VerifyPayment, user=Depends(get_current_user)):
    """
    Verify Razorpay signature and activate the contract.
    Stubbed: when RAZORPAY_ENABLED is False, this endpoint will reject.
    """
    contract = CONTRACT_MAP.get(payload.contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")

    if not RAZORPAY_ENABLED:
        raise HTTPException(503, "Payments not configured")

    # HMAC verification
    expected = hmac.new(
        RAZORPAY_KEY_SECRET.encode(),
        f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected, payload.razorpay_signature):
        raise HTTPException(400, "Invalid payment signature")

    user = await _activate_contract(user, contract, paid=True, payment_id=payload.razorpay_payment_id)
    return to_public_user(user)

# ---------- Contract activation + earnings ----------
async def _activate_contract(user: dict, contract: Contract, paid: bool, payment_id: Optional[str] = None) -> dict:
    user = await _accrue_earnings(user)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=contract.duration_days)
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "active_contract": contract.id,
            "contract_started_at": now.isoformat(),
            "contract_expires_at": expires.isoformat(),
            "last_claim_at": now.isoformat(),
        }},
    )
    tx = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "type": "contract_purchase",
        "amount_btc": 0.0,
        "description": f"Activated {contract.name} ({contract.tier})" + (f" · pay {payment_id}" if payment_id else ""),
        "created_at": now.isoformat(),
    }
    await db.transactions.insert_one(tx.copy())

    # Referral bonus: +20 GH/s permanent to referrer IF this is a paid purchase
    if paid and user.get("referred_by") and contract.price_usd > 0:
        ref_id = user["referred_by"]
        await db.users.update_one({"id": ref_id}, {"$inc": {"permanent_bonus_ghs": 20.0}})
        await db.transactions.insert_one({
            "id": str(uuid.uuid4()),
            "user_id": ref_id,
            "type": "referral_boost",
            "amount_btc": 0.0,
            "description": f"+20 GH/s permanent bonus · referee bought {contract.name}",
            "created_at": now.isoformat(),
        })

    user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return user

async def _accrue_earnings(user: dict, force_record: bool = False) -> dict:
    if not user.get("active_contract"):
        return user
    contract = CONTRACT_MAP.get(user["active_contract"])
    if not contract:
        return user

    now = datetime.now(timezone.utc)
    last_str = user.get("last_claim_at") or user.get("created_at")
    last = datetime.fromisoformat(last_str)
    if last.tzinfo is None:
        last = last.replace(tzinfo=timezone.utc)

    expires_str = user.get("contract_expires_at")
    if expires_str:
        expires = datetime.fromisoformat(expires_str)
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        end = min(now, expires)
    else:
        end = now

    seconds = max((end - last).total_seconds(), 0)
    if seconds <= 0:
        return user

    # Permanent bonus ghs scales the daily roi proportionally
    bonus = user.get("permanent_bonus_ghs", 0.0)
    multiplier = 1.0 + (bonus / contract.hash_rate_ghs if contract.hash_rate_ghs > 0 else 0.0)
    earned = contract.daily_btc_roi * multiplier * (seconds / 86400.0)
    if earned <= 0 and not force_record:
        return user

    new_balance = user.get("btc_balance", 0.0) + earned
    new_total = user.get("total_earned", 0.0) + earned
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "btc_balance": new_balance,
            "total_earned": new_total,
            "last_claim_at": now.isoformat(),
        }},
    )
    if earned > 0:
        await db.transactions.insert_one({
            "id": str(uuid.uuid4()),
            "user_id": user["id"],
            "type": "reward",
            "amount_btc": earned,
            "description": f"Mining reward ({contract.name})",
            "created_at": now.isoformat(),
        })
    user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return user

# ---------- App wiring ----------
app.include_router(api_router)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
logging.basicConfig(level=logging.INFO)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
