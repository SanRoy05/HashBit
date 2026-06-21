# CloudHash Simulator — PRD

## Overview
CloudHash is an educational React Native Expo mobile app that **simulates** a Bitcoin cloud-mining dashboard. No real Bitcoin is mined, stored, or transferred. The app is built for users who want to learn how cloud-mining UIs work (think NiceHash / ECOS) without financial risk.

## Why a simulation?
- Real BTC mining requires specialized ASIC hardware and cannot be done on a phone.
- Most app-store "cloud mining" apps are either scams or simulations. We chose **simulation** + clear disclaimers for App Store/Play Store compliance.

## Tech Stack
- **Backend**: FastAPI + MongoDB (Motor), JWT auth (bcrypt + jose).
- **Frontend**: Expo Router (file-based routing), React Native, reanimated, expo-image, expo-linear-gradient, expo-haptics.
- **External**: CoinGecko public API for live BTC/USD price (cached 60s).
- **Storage**: expo-secure-store for JWT.

## Core Features (v1 MVP)
1. **Auth**: Email/password register & login (JWT, bcrypt hash). Token stored in SecureStore.
2. **Dashboard (RIG)**: Live animated mining ring, live-incrementing BTC balance, hash rate, 24h earnings, total earned, status, recent activity, claim button. BTC/USD live price ticker.
3. **Plans (CONTRACTS)**: 4 tiers (Starter free, Pro $49, Elite $199, Titan $799). Hero card with server-room background + scrim. Activate plan.
4. **Wallet**: Total BTC/USD balance, withdraw stub, transaction history with filter chips (All/Rewards/Purchases).
5. **Profile**: Avatar, referral code, account menu, disclaimer, logout.

## Business model (revenue idea baked in)
- Free Starter tier serves as the funnel; Pro/Elite/Titan tiers are paid plans. In a real app these would be backed by Stripe and a real ASIC provider partner.

## Disclaimer
Every screen with money displays a clear "Educational simulation only. No real Bitcoin is mined or transferred." line.

## Known limitations / next steps
- Withdrawals are non-functional (button is wired but no-op).
- Contract purchase is free in the simulation; would need Stripe to be real.
- BTC/USD price is best-effort from CoinGecko; falls back to $67k cache on outage.
