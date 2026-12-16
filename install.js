(function () {
  let deferredPrompt = null;

  function detectEnvironment() {
    const ua = navigator.userAgent || '';
    const platform = navigator.platform || '';

    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isWindows = /Win/i.test(ua) && !isAndroid && !isIOS;
    const isMac = /Mac/i.test(ua) && !isIOS;

    const isInAppBrowser = /Zalo|FBAN|FBAV|Messenger|Instagram|Line|TikTok/i.test(ua);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    let osKey = 'windows';
    let osLabel = 'Máy tính Windows';
    if (isIOS) {
      osKey = 'ios';
      osLabel = 'iPhone / iPad (iOS)';
    } else if (isAndroid) {
      osKey = 'android';
      osLabel = 'Điện thoại Android';
    } else if (isMac) {
      osKey = 'macos';
      osLabel = 'MacBook / iMac (macOS)';
    } else if (!isWindows) {
      osKey = 'other';
      osLabel = 'Trình duyệt web';
    }

    return { osKey, osLabel, isIOS, isAndroid, isWindows, isMac, isInAppBrowser, isStandalone };
  }

  function showDownloadToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function updateInstallUI() {
    const env = detectEnvironment();
    const detectedEl = document.getElementById('detectedDeviceText');
    const heroTitle = document.getElementById('downloadHeroTitle');
    const heroDesc = document.getElementById('downloadHeroDesc');
    const mainBtn = document.getElementById('btnMainInstallNow');
    const statusBadge = document.getElementById('installStatusBadge');
    const inAppBanner = document.getElementById('inAppBrowserWarning');

    if (!detectedEl) return;

    detectedEl.textContent = env.osLabel;
    inAppBanner.style.display = env.isInAppBrowser ? 'block' : 'none';

    // Highlight current device card
    document.querySelectorAll('.device-card').forEach((card) => {
      const isMatch = card.dataset.os === env.osKey;
      card.classList.toggle('current-device', isMatch);
      const tag = card.querySelector('.current-tag');
      if (tag) tag.style.display = isMatch ? 'inline-flex' : 'none';
    });

    if (env.isStandalone) {
      statusBadge.className = 'badge badge-green';
      statusBadge.textContent = '✓ Đã cài đặt thành công trên máy này';
      heroTitle.textContent = 'Bạn đang dùng bản ứng dụng NQ Quản Lí Kho';
      heroDesc.textContent =
        'Ứng dụng đã được cài sẵn trên thiết bị này và chạy mượt cả khi mất mạng. Bạn có thể chia sẻ mã QR bên dưới để cài thêm cho máy tính hoặc điện thoại khác.';
      mainBtn.style.display = 'none';
      return;
    }

    if (deferredPrompt) {
      statusBadge.className = 'badge badge-blue';
      statusBadge.textContent = '⚡ Sẵn sàng cài đặt 1 chạm';
      heroTitle.textContent = `Cài đặt NQ Quản Lí Kho cho ${env.osLabel}`;
      heroDesc.textContent =
        'Bấm nút bên dưới để đưa phần mềm ra thẳng màn hình chính, mở cửa sổ riêng biệt và sử dụng ổn định kể cả khi không có Internet.';
      mainBtn.style.display = 'inline-flex';
      mainBtn.textContent = `⬇️ Cài ngay cho ${env.osLabel}`;
    } else if (env.isIOS) {
      statusBadge.className = 'badge badge-orange';
      statusBadge.textContent = '🍎 Hướng dẫn cài đặt trên iPhone / iPad';
      heroTitle.textContent = 'Cài NQ Quản Lí Kho lên màn hình chính iPhone';
      heroDesc.textContent =
        'Trên iPhone/iPad, bạn mở bằng trình duyệt Safari rồi bấm nút Chia sẻ (⬆️) → chọn "Thêm vào Màn hình chính" để dùng như app gốc.';
      mainBtn.style.display = 'inline-flex';
      mainBtn.textContent = '📖 Xem 3 bước cài trên iPhone';
    } else {
      statusBadge.className = 'badge badge-blue';
      statusBadge.textContent = '💻 Hỗ trợ Windows · Mac · Android · iOS';
      heroTitle.textContent = `Cài đặt NQ Quản Lí Kho cho ${env.osLabel}`;
      heroDesc.textContent =
        'Nếu nút cài tự động chưa bật, bạn chỉ cần làm theo 2 bước ngắn gọn trong thẻ thiết bị tương ứng bên dưới (mất chưa tới 10 giây).';
      mainBtn.style.display = 'inline-flex';
      mainBtn.textContent = `⬇️ Cài đặt cho ${env.osLabel}`;
    }
  }

  async function triggerInstall(targetOs) {
    const env = detectEnvironment();

    if (env.isStandalone) {
      showDownloadToast('Ứng dụng đã được cài đặt sẵn trên thiết bị này rồi!');
      return;
    }

    if (env.isInAppBrowser) {
      showDownloadToast('Vui lòng bấm dấu (...) góc màn hình → chọn "Mở bằng trình duyệt" (Chrome/Safari) để cài App.');
      const warn = document.getElementById('inAppBrowserWarning');
      if (warn) warn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    // Native 1-click install if supported and matching desktop/android
    if (deferredPrompt && targetOs !== 'ios') {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice && choice.outcome === 'accepted') {
        showDownloadToast('Đang cài đặt NQ Quản Lí Kho lên thiết bị của bạn...');
        deferredPrompt = null;
        updateInstallUI();
      }
      return;
    }

    // Fallback: scroll to specific OS instruction card and highlight it
    const osToFocus = targetOs || env.osKey;
    const card = document.querySelector(`.device-card[data-os="${osToFocus}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('pulse-highlight');
      setTimeout(() => card.classList.remove('pulse-highlight'), 1800);
    }

    if (osToFocus === 'ios') {
      showDownloadToast('Trên Safari: Bấm biểu tượng Chia sẻ (⬆️) → chọn "Thêm vào Màn hình chính".');
    } else if (osToFocus === 'windows' || osToFocus === 'macos') {
      showDownloadToast('Trên Chrome/Edge: Bấm biểu tượng cài đặt (⬇️) ở góc phải thanh địa chỉ để cài.');
    } else if (osToFocus === 'android') {
      showDownloadToast('Trên Chrome Android: Bấm dấu 3 chấm (⋮) góc trên phải → chọn "Cài đặt ứng dụng".');
    }
  }

  function setupShareAndQR() {
    const appUrl = window.location.href.split('#')[0];
    const urlInput = document.getElementById('shareAppUrlInput');
    const qrImg = document.getElementById('appQrImage');
    const qrFallback = document.getElementById('appQrFallback');

    if (urlInput) urlInput.value = appUrl;

    if (qrImg && qrFallback) {
      if (navigator.onLine) {
        const qrSrc =
          'https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=' +
          encodeURIComponent(appUrl);
        qrImg.src = qrSrc;
        qrImg.style.display = 'block';
        qrFallback.style.display = 'none';
        qrImg.onerror = () => {
          qrImg.style.display = 'none';
          qrFallback.style.display = 'flex';
        };
      } else {
        qrImg.style.display = 'none';
        qrFallback.style.display = 'flex';
      }
    }
  }

  async function copyAppLink() {
    const url = window.location.href.split('#')[0];
    try {
      await navigator.clipboard.writeText(url);
      showDownloadToast('Đã sao chép đường link tải NQ Quản Lí Kho!');
    } catch {
      const input = document.getElementById('shareAppUrlInput');
      if (input) {
        input.select();
        document.execCommand('copy');
        showDownloadToast('Đã sao chép đường link tải App!');
      }
    }
  }

  function initDownloadCenter() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      updateInstallUI();
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      showDownloadToast('Cài đặt NQ Quản Lí Kho thành công!');
      updateInstallUI();
    });

    window.addEventListener('online', setupShareAndQR);
    window.addEventListener('offline', setupShareAndQR);

    const mainBtn = document.getElementById('btnMainInstallNow');
    if (mainBtn) {
      mainBtn.addEventListener('click', () => {
        const env = detectEnvironment();
        triggerInstall(env.osKey);
      });
    }

    document.querySelectorAll('[data-install-os]').forEach((btn) => {
      btn.addEventListener('click', () => triggerInstall(btn.dataset.installOs));
    });

    const copyBtn = document.getElementById('btnCopyAppLink');
    if (copyBtn) copyBtn.addEventListener('click', copyAppLink);

    updateInstallUI();
    setupShareAndQR();
  }

  document.addEventListener('DOMContentLoaded', initDownloadCenter);
})();
