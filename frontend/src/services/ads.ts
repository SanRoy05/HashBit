// Google Mobile Ads wrapper with graceful fallback.
// - On native builds with AdMob installed: uses real RewardedAd
// - On Expo Go / Web / failed import: falls back to 2.5s simulation
import { Platform } from "react-native";

// Test ad unit IDs from Google (safe to use during development)
const TEST_REWARDED_ANDROID = "ca-app-pub-3940256099942544/5224354917";
const TEST_REWARDED_IOS = "ca-app-pub-3940256099942544/1712485313";

let mod: any = null;
try {
  if (Platform.OS !== "web") {
    mod = require("react-native-google-mobile-ads");
  }
} catch {
  mod = null;
}

export const ADS_AVAILABLE = !!(mod?.RewardedAd && Platform.OS !== "web");
const REWARDED_AD_UNIT_ID = Platform.OS === "ios" ? TEST_REWARDED_IOS : TEST_REWARDED_ANDROID;

let initialized = false;
async function initOnce() {
  if (initialized || !ADS_AVAILABLE) return;
  try {
    await mod.default().initialize();
    initialized = true;
  } catch (e) {
    // ignore
  }
}

/**
 * Show a rewarded ad and resolve only after the user has earned the reward.
 * Falls back to a 2.5s simulated wait when AdMob is unavailable.
 */
export async function showRewardedAd(): Promise<{ simulated: boolean }> {
  if (!ADS_AVAILABLE) {
    // Simulation fallback (Expo Go / Web)
    await new Promise((r) => setTimeout(r, 2500));
    return { simulated: true };
  }

  await initOnce();
  return new Promise((resolve, reject) => {
    const { RewardedAd, RewardedAdEventType, AdEventType } = mod;
    const ad = RewardedAd.createForAdRequest(REWARDED_AD_UNIT_ID, {
      requestNonPersonalizedAdsOnly: true,
    });

    let earned = false;
    const offEarned = ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
      earned = true;
    });
    const offClosed = ad.addAdEventListener(AdEventType.CLOSED, () => {
      offEarned();
      offClosed();
      offLoaded();
      offError();
      if (earned) resolve({ simulated: false });
      else reject(new Error("Ad closed before reward earned"));
    });
    const offError = ad.addAdEventListener(AdEventType.ERROR, (err: any) => {
      offEarned(); offClosed(); offLoaded(); offError();
      reject(new Error(err?.message || "Ad failed to load"));
    });
    const offLoaded = ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
      ad.show().catch((e: any) => reject(e));
    });

    ad.load();
  });
}
