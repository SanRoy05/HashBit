from fastapi import FastAPI, APIRouter, HTTPException, Depends, status
from fastapi.security import OAuth2PasswordBearer
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
from passlib.context import CryptContext
from jose import jwt, JWTError
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional
import os
import uuid
import logging
import asyncio
import httpx

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# ---------- Config ----------
MONGO_URL = os.environ['MONGO_URL']
DB_NAME = os.environ['DB_NAME']
JWT_SECRET = os.environ['JWT_SECRET_KEY']
JWT_ALG = os.environ.get('JWT_ALGORITHM', 'HS256')
JWT_EXPIRE_MIN = int(os.environ.get('JWT_ACCESS_TOKEN_EXPIRE_MINUTES', 10080))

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
    active_contract: Optional[str] = None
    contract_expires_at: Optional[str] = None
    total_earned: float
    referral_code: str
    created_at: str

class Contract(BaseModel):
    id: str
    name: str
    tier: str
    hash_rate_ghs: float
    duration_days: int
    price_usd: float
    daily_btc_roi: float
    description: str

class TransactionPublic(BaseModel):
    id: str
    type: str  # "reward", "contract_purchase", "withdraw"
    amount_btc: float
    description: str
    created_at: str

# ---------- Helpers ----------
def hash_password(p: str) -> str:
    return pwd_ctx.hash(p)

def verify_password(p: str, h: str) -> bool:
    return pwd_ctx.verify(p, h)

def create_token(user_id: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=JWT_EXPIRE_MIN)
    return jwt.encode({"sub": user_id, "exp": expire}, JWT_SECRET, algorithm=JWT_ALG)

async def get_current_user(token: str = Depends(oauth2_scheme)) -> dict:
    creds_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        uid = payload.get("sub")
        if not uid:
            raise creds_exc
    except JWTError:
        raise creds_exc

    user = await db.users.find_one({"id": uid}, {"_id": 0})
    if not user:
        raise creds_exc
    return user

def to_public_user(u: dict) -> UserPublic:
    return UserPublic(
        id=u["id"],
        email=u["email"],
        name=u.get("name"),
        btc_balance=u.get("btc_balance", 0.0),
        hash_rate_ghs=u.get("hash_rate_ghs", 0.0),
        active_contract=u.get("active_contract"),
        contract_expires_at=u.get("contract_expires_at"),
        total_earned=u.get("total_earned", 0.0),
        referral_code=u.get("referral_code", ""),
        created_at=u.get("created_at", ""),
    )

# ---------- Contracts catalog ----------
CONTRACTS: List[Contract] = [
    Contract(
        id="starter",
        name="Starter Rig",
        tier="Basic",
        hash_rate_ghs=50.0,
        duration_days=30,
        price_usd=0.0,
        daily_btc_roi=0.00002,
        description="Free trial rig. 50 GH/s simulated hash power for 30 days. No commitment.",
    ),
    Contract(
        id="pro",
        name="Pro Miner S19",
        tier="Pro",
        hash_rate_ghs=500.0,
        duration_days=90,
        price_usd=49.0,
        daily_btc_roi=0.0002,
        description="Industrial-grade simulated rig. 500 GH/s for 90 days.",
    ),
    Contract(
        id="elite",
        name="Elite Farm",
        tier="Elite",
        hash_rate_ghs=2500.0,
        duration_days=180,
        price_usd=199.0,
        daily_btc_roi=0.001,
        description="Full data-center simulation. 2.5 TH/s sustained for 6 months.",
    ),
    Contract(
        id="titan",
        name="Titan Whale",
        tier="Titan",
        hash_rate_ghs=10000.0,
        duration_days=365,
        price_usd=799.0,
        daily_btc_roi=0.004,
        description="The whale tier — 10 TH/s for one year. Maximum simulated yield.",
    ),
]

CONTRACT_MAP = {c.id: c for c in CONTRACTS}

# ---------- Routes ----------
@api_router.get("/")
async def root():
    return {"message": "CloudHash Simulator API", "disclaimer": "This is an educational simulation. No real Bitcoin is mined."}

@api_router.post("/auth/register", response_model=TokenResponse, status_code=201)
async def register(payload: UserCreate):
    existing = await db.users.find_one({"email": payload.email})
    if existing:
        raise HTTPException(400, "Email already registered")
    uid = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    user_doc = {
        "id": uid,
        "email": payload.email,
        "name": payload.name or payload.email.split("@")[0],
        "hashed_password": hash_password(payload.password),
        "btc_balance": 0.0,
        "hash_rate_ghs": 0.0,
        "active_contract": None,
        "contract_started_at": None,
        "contract_expires_at": None,
        "last_claim_at": now,
        "total_earned": 0.0,
        "referral_code": uid[:8].upper(),
        "created_at": now,
    }
    await db.users.insert_one(user_doc.copy())
    return TokenResponse(access_token=create_token(uid))

@api_router.post("/auth/login", response_model=TokenResponse)
async def login(payload: UserLogin):
    user = await db.users.find_one({"email": payload.email})
    if not user or not verify_password(payload.password, user["hashed_password"]):
        raise HTTPException(401, "Incorrect email or password")
    return TokenResponse(access_token=create_token(user["id"]))

@api_router.get("/auth/me", response_model=UserPublic)
async def me(user=Depends(get_current_user)):
    # Auto-accrue pending earnings before returning
    user = await _accrue_earnings(user)
    return to_public_user(user)

@api_router.get("/contracts", response_model=List[Contract])
async def list_contracts():
    return CONTRACTS

@api_router.post("/contracts/{contract_id}/start", response_model=UserPublic)
async def start_contract(contract_id: str, user=Depends(get_current_user)):
    contract = CONTRACT_MAP.get(contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")

    # Accrue any earnings on the previous contract first
    user = await _accrue_earnings(user)

    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=contract.duration_days)
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "active_contract": contract.id,
            "hash_rate_ghs": contract.hash_rate_ghs,
            "contract_started_at": now.isoformat(),
            "contract_expires_at": expires.isoformat(),
            "last_claim_at": now.isoformat(),
        }},
    )
    # Record transaction
    tx = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "type": "contract_purchase",
        "amount_btc": 0.0,
        "description": f"Started {contract.name} ({contract.tier})",
        "created_at": now.isoformat(),
    }
    await db.transactions.insert_one(tx.copy())

    user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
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

# Cached BTC price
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
            _btc_price_cache["change_24h"] = 0.0
    return _btc_price_cache

# ---------- Earnings engine ----------
async def _accrue_earnings(user: dict, force_record: bool = False) -> dict:
    """
    Accrue simulated mining rewards based on the time since last_claim_at.
    Daily payout = contract.daily_btc_roi (per active contract).
    """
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

    # Cap at contract expiry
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

    earned = contract.daily_btc_roi * (seconds / 86400.0)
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
        tx = {
            "id": str(uuid.uuid4()),
            "user_id": user["id"],
            "type": "reward",
            "amount_btc": earned,
            "description": f"Mining reward ({contract.name})",
            "created_at": now.isoformat(),
        }
        await db.transactions.insert_one(tx.copy())

    user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return user

# ---------- App wiring ----------
app.include_router(api_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
logging.basicConfig(level=logging.INFO)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
