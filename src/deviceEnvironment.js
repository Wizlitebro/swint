let highEntropyDeviceModel = '';

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

function isSmartDisplay(userAgent, screenWidth, screenHeight) {
  if (/Nest Hub|Smart Display|CrKey/i.test(userAgent)) return true;
  const knownDisplaySize = (
    (screenWidth === 1024 && screenHeight === 600)
    || (screenWidth === 1280 && screenHeight === 800)
  );
  return knownDisplaySize && /CrOS|Android/i.test(userAgent);
}

function getDeviceProfile() {
  const userAgent = navigator.userAgent || '';
  const userAgentData = navigator.userAgentData;
  const screenWidth = Math.min(window.screen.width, window.screen.height);
  const screenHeight = Math.max(window.screen.width, window.screen.height);
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isLandscape = width > height;
  const hasTouch = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
  const isIPhone = /iPhone|iPod/i.test(userAgent);
  const isIPad = /iPad/i.test(userAgent) || (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(userAgent) || userAgentData?.platform === 'Android';
  const isMobile = userAgentData?.mobile === true || /Mobile|iPhone|iPod/i.test(userAgent);
  const isAndroidTablet = isAndroid && hasTouch && !isMobile;
  const explicitIslandModel = /iPhone\s?(1[5-9]|2\d)/i.test(highEntropyDeviceModel || userAgentData?.model || '');
  const likelyIslandScreen = screenWidth >= 393 && screenHeight >= 852;
  const hasDynamicIsland = isIPhone && (explicitIslandModel || likelyIslandScreen);

  let deviceType;
  if (isIPhone) deviceType = hasDynamicIsland ? 'ios-notch-island' : 'ios-standard';
  else if (isSmartDisplay(userAgent, window.screen.width, window.screen.height)) deviceType = 'smart-display';
  else if (isIPad || isAndroidTablet || /Tablet/i.test(userAgent) || (hasTouch && !isMobile && width >= 600 && width < 1100)) deviceType = 'tablet';
  else if (isAndroid) deviceType = 'android';
  else if (width >= 1440) deviceType = 'desktop';
  else deviceType = 'laptop';

  return { deviceType, hasDynamicIsland, isLandscape, standalone: isStandalone() };
}

function applyDeviceProfile() {
  const profile = getDeviceProfile();
  const root = document.documentElement;
  root.dataset.deviceType = profile.deviceType;
  root.dataset.hasDynamicIsland = String(profile.hasDynamicIsland);
  root.dataset.deviceLandscape = String(profile.isLandscape);
  root.dataset.standalone = String(profile.standalone);
}

export function initializeDeviceEnvironment() {
  applyDeviceProfile();
  window.addEventListener('resize', applyDeviceProfile, { passive: true });
  window.addEventListener('orientationchange', applyDeviceProfile, { passive: true });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', applyDeviceProfile);
  const userAgentData = navigator.userAgentData;
  if (userAgentData?.getHighEntropyValues) {
    userAgentData.getHighEntropyValues(['model'])
      .then(({ model }) => {
        highEntropyDeviceModel = model || '';
        applyDeviceProfile();
      })
      .catch((error) => console.debug('Optional device model detection was unavailable:', error));
  }
}
