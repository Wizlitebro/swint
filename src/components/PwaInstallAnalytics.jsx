import { useEffect } from 'react';
import { getDeviceCategory } from '../lib/deviceCategory.js';
import { sb } from '../supabase';

const INSTALL_ID_KEY = 'swint-pwa-install-id';
const RECORDED_INSTALL_ID_KEY = 'swint-pwa-recorded-install-id';
const PENDING_INSTALL_KEY = 'swint-pwa-install-pending';

function createInstallId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function isStandaloneInstall() {
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

export default function PwaInstallAnalytics({ profile }) {
  useEffect(() => {
    if (!profile?.id) return undefined;
    let active = true;

    const recordInstall = async () => {
      try {
        let installId = localStorage.getItem(INSTALL_ID_KEY);
        if (!installId) {
          installId = createInstallId();
          localStorage.setItem(INSTALL_ID_KEY, installId);
        }
        if (localStorage.getItem(RECORDED_INSTALL_ID_KEY) === installId) {
          localStorage.removeItem(PENDING_INSTALL_KEY);
          return;
        }

        const { error } = await sb.rpc('record_platform_pwa_install', {
          p_install_id: installId,
          p_device_type: getDeviceCategory(),
        });
        if (error) throw error;
        if (active) {
          localStorage.setItem(RECORDED_INSTALL_ID_KEY, installId);
          localStorage.removeItem(PENDING_INSTALL_KEY);
        }
      } catch (error) {
        console.error('Could not record PWA installation analytics:', error);
      }
    };

    const checkStandaloneInstall = () => {
      try {
        if (isStandaloneInstall()) localStorage.setItem(PENDING_INSTALL_KEY, 'true');
        if (localStorage.getItem(PENDING_INSTALL_KEY) === 'true') recordInstall();
      } catch (error) {
        console.error('Could not read PWA installation state:', error);
      }
    };
    const handleAppInstalled = () => {
      try {
        const installId = localStorage.getItem(INSTALL_ID_KEY);
        if (installId && localStorage.getItem(RECORDED_INSTALL_ID_KEY) === installId) {
          localStorage.setItem(INSTALL_ID_KEY, createInstallId());
          localStorage.removeItem(RECORDED_INSTALL_ID_KEY);
        }
        localStorage.setItem(PENDING_INSTALL_KEY, 'true');
      } catch (error) {
        console.error('Could not save PWA installation state:', error);
      }
      recordInstall();
    };
    checkStandaloneInstall();
    window.addEventListener('appinstalled', handleAppInstalled);
    document.addEventListener('visibilitychange', checkStandaloneInstall);
    return () => {
      active = false;
      window.removeEventListener('appinstalled', handleAppInstalled);
      document.removeEventListener('visibilitychange', checkStandaloneInstall);
    };
  }, [profile?.id]);

  return null;
}
