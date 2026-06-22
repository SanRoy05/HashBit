# CloudHash Simulator — PRD (v1.1)

## Overview
Educational React Native Expo mobile app that **simulates** Bitcoin cloud mining. No real BTC is mined or transferred. Includes worldwide audience features.

## v1.1 Updates (this iteration)
- **i18n**: English, Hindi, Spanish, Arabic, Chinese (5 languages). Switcher in Profile.
- **Referral program**:
  - Referrer earns **0.0000001 BTC** per signup using their code
  - Referrer earns **+20 GH/s permanent boost** every time a referee buys a paid plan
  - Permanent bonus scales daily ROI proportionally to active contract base hash rate
- **Leaderboards**:
  - Top Earners (by total_earned) and Top Hashers (by effective hash rate)
  - Tabs in a new RANK bottom tab
  - Country flags + medals for top 3
- **Country & Currency**:
  - Backend auto-detects from IP via ipapi.co on registration
  - Manual override via Profile → Country (18 countries seeded)
  - India = INR pricing; all others = USD
- **Payments (Razorpay stub)**:
  - `/api/payments/status`, `/api/payments/order`, `/api/payments/verify`
  - Returns 503 with clear message until owner adds `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in backend `.env`
  - Signature verification (HMAC SHA256) ready to go
  - Paid plans (Pro / Elite / Titan) show "Buy Plan" → toast about payments not yet active
- **Contract pricing**: Each contract has both `price_usd` and `price_inr`. UI auto-selects based on user's currency.

## Tech Stack
Backend: FastAPI + MongoDB (Motor), JWT (bcrypt + jose), Razorpay (stub mode), httpx for ipapi & CoinGecko.
Frontend: Expo Router, react-native-reanimated, expo-image, expo-linear-gradient, expo-clipboard, expo-haptics, custom lightweight i18n hook.

## Tabs (5)
RIG · PLANS · WALLET · RANK · ACCOUNT

## Disclaimer
Every screen displays the "Educational simulation only" message.

## Known limitations
- Razorpay live payments require user to add API keys (informed via UI banner).
- Withdrawals stubbed (button no-op).
- ipapi.co rate-limited; falls back to "US" if blocked.
- RTL layout for Arabic is not force-applied (text is rendered but layout stays LTR).
