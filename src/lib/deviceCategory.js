export function getDeviceCategory() {
  const deviceType = document.documentElement.dataset.deviceType;
  if (deviceType === 'tablet') return 'tablet';
  if (['ios-notch-island', 'ios-standard', 'android'].includes(deviceType)) return 'mobile';
  if (['desktop', 'laptop', 'smart-display'].includes(deviceType)) return 'desktop';
  if (navigator.maxTouchPoints > 0 && window.innerWidth >= 600 && window.innerWidth < 1100) return 'tablet';
  if (/Android|iPhone|iPod|Mobile/i.test(navigator.userAgent || '')) return 'mobile';
  return 'desktop';
}
