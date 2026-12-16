(function () {
  // ================== DÁN KHÓA CÔNG KHAI TỪ ADMIN.HTML VÀO DÒNG DƯỚI ==================
  const NQ_PUBLIC_KEY_JWK = null;
  // ====================================================================================

  const TRIAL_DAYS = 7;
  const STORAGE_DEVICE = 'nq_kho_device_id';
  const STORAGE_LICENSE = 'nq_kho_license_key';
  const STORAGE_TRIAL = 'nq_kho_trial_start';
  const STORAGE_LAST_SEEN = 'nq_kho_last_seen';

  let currentStatus = {
    state: 'trial',
    deviceId: '',
    customerName: '',
    planLabel: 'Dùng thử miễn phí',
    expiresAt: null,
    daysLeft: TRIAL_DAYS,
    locked: false,
    keyConfigured: Boolean(NQ_PUBLIC_KEY_JWK)
  };

  function generateDeviceId() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const part = (len) => {
      let s = '';
      const arr = new Uint8Array(len);
      crypto.getRandomValues(arr);
      for (let i = 0; i < len; i++) {
        s += chars[arr[i] % chars.length];
      }
      return s;
    };
    return `NQ-${part(4)}-${part(4)}`;
  }

  function base64UrlToBytes(b64url) {
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function decodePayload(b64url) {
    const bytes = base64UrlToBytes(b64url);
    const jsonStr = new TextDecoder().decode(bytes);
    return JSON.parse(jsonStr);
  }

  function formatDateVN(ts) {
    if (!ts) return 'Vĩnh viễn';
    return new Date(ts).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  }

  function getPlanLabel(planCode) {
    if (planCode === 'LIFE') return 'Bản quyền Trọn đời';
    if (planCode === '1Y') return 'Bản quyền 1 năm';
    if (planCode === '6M') return 'Bản quyền 6 tháng';
    if (planCode === '1M') return 'Bản quyền 1 tháng';
    return 'Bản quyền Pro';
  }

  async function ensureDeviceId() {
    let id = localStorage.getItem(STORAGE_DEVICE);
    let dbId = window.NQDB ? await window.NQDB.getSetting('deviceId') : null;
    id = id || dbId || generateDeviceId();
    localStorage.setItem(STORAGE_DEVICE, id);
    if (window.NQDB && dbId !== id) {
      await window.NQDB.setSetting('deviceId', id);
    }
    return id;
  }

  async function ensureTrialStart() {
    let ts = Number(localStorage.getItem(STORAGE_TRIAL)) || 0;
    let dbTs = window.NQDB ? Number(await window.NQDB.getSetting('trialStart')) || 0 : 0;
    if (!ts && !dbTs) {
      ts = Date.now();
    } else if (ts && dbTs) {
      ts = Math.min(ts, dbTs);
    } else {
      ts = ts || dbTs;
    }
    localStorage.setItem(STORAGE_TRIAL, String(ts));
    if (window.NQDB && dbTs !== ts) {
      await window.NQDB.setSetting('trialStart', ts);
    }
    return ts;
  }

  async function checkAndUpdateClock() {
    const now = Date.now();
    const lastLocal = Number(localStorage.getItem(STORAGE_LAST_SEEN)) || 0;
    const lastDb = window.NQDB ? Number(await window.NQDB.getSetting('lastSeenAt')) || 0 : 0;
    const lastSeen = Math.max(lastLocal, lastDb);

    // Cho phép lệch tối đa 15 phút (tránh báo nhầm khi đổi múi giờ nhỏ)
    const clockRolledBack = lastSeen > 0 && now + 15 * 60 * 1000 < lastSeen;

    if (!clockRolledBack) {
      localStorage.setItem(STORAGE_LAST_SEEN, String(now));
      if (window.NQDB) {
        await window.NQDB.setSetting('lastSeenAt', now);
      }
    }
    return { clockRolledBack, lastSeen };
  }

  async function verifyKey(rawKey) {
    const keyStr = String(rawKey || '').trim();
    if (!keyStr) {
      return { valid: false, reason: 'Vui lòng nhập mã kích hoạt.' };
    }
    if (!NQ_PUBLIC_KEY_JWK) {
      return {
        valid: false,
        reason:
          'Chủ phần mềm chưa gắn Khóa Công Khai vào tệp license.js. Hãy mở trang admin.html để tạo Khóa Chủ và dán vào license.js trước.'
      };
    }
    if (!keyStr.startsWith('NQPRO-')) {
      return { valid: false, reason: 'Định dạng mã không hợp lệ (mã chuẩn phải bắt đầu bằng NQPRO-).' };
    }

    const body = keyStr.slice(6);
    const parts = body.split('.');
    if (parts.length !== 2) {
      return { valid: false, reason: 'Mã kích hoạt bị thiếu ký tự hoặc sai cấu trúc.' };
    }

    const [payloadB64, sigB64] = parts;

    try {
      const publicKey = await crypto.subtle.importKey(
        'jwk',
        NQ_PUBLIC_KEY_JWK,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );

      const dataBytes = new TextEncoder().encode(payloadB64);
      const sigBytes = base64UrlToBytes(sigB64);

      const isSignatureValid = await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        publicKey,
        sigBytes,
        dataBytes
      );

      if (!isSignatureValid) {
        return { valid: false, reason: 'Mã kích hoạt không hợp lệ hoặc đã bị chỉnh sửa.' };
      }

      const payload = decodePayload(payloadB64);
      const myDeviceId = currentStatus.deviceId || (await ensureDeviceId());

      if (payload.d && payload.d !== 'ANY' && payload.d !== myDeviceId) {
        return {
          valid: false,
          reason: `Mã này chỉ cấp riêng cho Mã máy "${payload.d}". Máy hiện tại của bạn là "${myDeviceId}".`
        };
      }

      const clockInfo = await checkAndUpdateClock();
      if (payload.exp) {
        if (clockInfo.clockRolledBack) {
          return {
            valid: false,
            reason: 'Phát hiện đồng hồ thiết bị bị chỉnh lùi ngày. Vui lòng đặt lại ngày giờ chính xác.'
          };
        }
        if (Date.now() > Number(payload.exp)) {
          return {
            valid: false,
            reason: `Mã bản quyền đã hết hạn vào ngày ${formatDateVN(payload.exp)}. Vui lòng gia hạn.`
          };
        }
      }

      return { valid: true, payload };
    } catch (err) {
      return { valid: false, reason: 'Không thể xác thực mã kích hoạt này. Vui lòng kiểm tra lại.' };
    }
  }

  function renderLicenseUI() {
    const topBadge = document.getElementById('licenseTopBadge');
    const reportStatusText = document.getElementById('reportLicenseStatus');
    const modalDeviceEl = document.getElementById('licDeviceId');
    const modalStatusBox = document.getElementById('licCurrentStatusBox');
    const closeBtn = document.getElementById('btnCloseLicenseModal');

    if (modalDeviceEl) modalDeviceEl.textContent = currentStatus.deviceId;

    if (topBadge) {
      if (currentStatus.state === 'active') {
        topBadge.className = 'badge badge-green';
        topBadge.textContent =
          currentStatus.expiresAt === null
            ? '👑 Bản quyền Trọn đời'
            : `🔑 Pro (Còn ${currentStatus.daysLeft} ngày)`;
      } else if (currentStatus.state === 'trial') {
        topBadge.className = 'badge badge-orange';
        topBadge.textContent = `⏳ Dùng thử (${currentStatus.daysLeft} ngày)`;
      } else {
        topBadge.className = 'badge badge-red';
        topBadge.textContent = '🔒 Hết hạn bản quyền';
      }
    }

    if (reportStatusText) {
      if (currentStatus.state === 'active') {
        reportStatusText.innerHTML =
          `<strong>${currentStatus.planLabel}</strong> · Chủ sở hữu: <strong>${currentStatus.customerName || 'Khách hàng'}</strong> · Hạn dùng: <strong>${formatDateVN(currentStatus.expiresAt)}</strong> · Mã máy: <code>${currentStatus.deviceId}</code>`;
      } else if (currentStatus.state === 'trial') {
        reportStatusText.innerHTML =
          `Đang ở chế độ <strong>Dùng thử miễn phí (còn ${currentStatus.daysLeft} ngày)</strong> · Mã máy: <code>${currentStatus.deviceId}</code>`;
      } else {
        reportStatusText.innerHTML =
          `<span style="color:#b91c1c; font-weight:700;">Đã hết hạn dùng thử / bản quyền.</span> Vui lòng nhập mã kích hoạt mới · Mã máy: <code>${currentStatus.deviceId}</code>`;
      }
    }

    if (modalStatusBox) {
      if (currentStatus.state === 'active') {
        modalStatusBox.className = 'insight-item good';
        modalStatusBox.innerHTML =
          `✅ <strong>Đang kích hoạt: ${currentStatus.planLabel}</strong><br/>Khách hàng: ${currentStatus.customerName || 'Thành viên Pro'} · Hiệu lực đến: <strong>${formatDateVN(currentStatus.expiresAt)}</strong>`;
      } else if (currentStatus.state === 'trial') {
        modalStatusBox.className = 'insight-item warn';
        modalStatusBox.innerHTML =
          `⏳ <strong>Đang dùng thử miễn phí (còn ${currentStatus.daysLeft} ngày)</strong><br/>${
            currentStatus.keyConfigured
              ? 'Gửi Mã máy bên dưới cho nhà cung cấp để mua gói 1 năm hoặc Trọn đời.'
              : 'Lưu ý cho Chủ phần mềm: Bạn chưa dán Khóa Công Khai từ trang admin.html vào tệp license.js.'
          }`;
      } else {
        modalStatusBox.className = 'insight-item danger';
        modalStatusBox.innerHTML =
          `🔒 <strong>Thời gian sử dụng đã hết hạn</strong><br/>Vui lòng gửi Mã máy bên dưới cho NQ Quản Lí Kho để nhận mã kích hoạt gói 1 năm hoặc Trọn đời.`;
      }
    }

    if (closeBtn) {
      closeBtn.style.display = currentStatus.locked ? 'none' : 'inline-flex';
    }
  }

  function openModal() {
    renderLicenseUI();
    const msgEl = document.getElementById('licMessage');
    if (msgEl) msgEl.textContent = '';
    const modal = document.getElementById('licenseModal');
    if (modal) modal.classList.add('open');
  }

  function closeModal() {
    if (currentStatus.locked) return;
    const modal = document.getElementById('licenseModal');
    if (modal) modal.classList.remove('open');
  }

  async function evaluateStatus() {
    const deviceId = await ensureDeviceId();
    const trialStart = await ensureTrialStart();
    const clockInfo = await checkAndUpdateClock();

    const savedKey =
      localStorage.getItem(STORAGE_LICENSE) ||
      (window.NQDB ? await window.NQDB.getSetting('licenseKey') : null);

    currentStatus.deviceId = deviceId;
    currentStatus.keyConfigured = Boolean(NQ_PUBLIC_KEY_JWK);

    if (savedKey && NQ_PUBLIC_KEY_JWK) {
      const result = await verifyKey(savedKey);
      if (result.valid) {
        const p = result.payload;
        const daysLeft = p.exp
          ? Math.max(0, Math.ceil((Number(p.exp) - Date.now()) / (24 * 60 * 60 * 1000)))
          : 99999;
        currentStatus = {
          state: 'active',
          deviceId,
          customerName: p.c || 'Khách hàng Pro',
          planLabel: getPlanLabel(p.p),
          expiresAt: p.exp ? Number(p.exp) : null,
          daysLeft,
          locked: false,
          keyConfigured: true
        };
        renderLicenseUI();
        return currentStatus;
      }
    }

    // Fallback: kiểm tra thời gian dùng thử 7 ngày
    const elapsedDays = (Date.now() - trialStart) / (24 * 60 * 60 * 1000);
    const daysLeft = Math.max(0, Math.ceil(TRIAL_DAYS - elapsedDays));

    if (!clockInfo.clockRolledBack && daysLeft > 0) {
      currentStatus = {
        state: 'trial',
        deviceId,
        customerName: '',
        planLabel: 'Dùng thử miễn phí',
        expiresAt: trialStart + TRIAL_DAYS * 24 * 60 * 60 * 1000,
        daysLeft,
        locked: false,
        keyConfigured: Boolean(NQ_PUBLIC_KEY_JWK)
      };
    } else {
      // Chỉ khóa cứng khi Chủ phần mềm đã gắn Khóa Công Khai thật
      const shouldLock = Boolean(NQ_PUBLIC_KEY_JWK);
      currentStatus = {
        state: 'expired',
        deviceId,
        customerName: '',
        planLabel: 'Đã hết hạn',
        expiresAt: trialStart + TRIAL_DAYS * 24 * 60 * 60 * 1000,
        daysLeft: 0,
        locked: shouldLock,
        keyConfigured: Boolean(NQ_PUBLIC_KEY_JWK)
      };
    }

    renderLicenseUI();
    if (currentStatus.locked) {
      openModal();
    }
    return currentStatus;
  }

  async function activateKey(rawKey) {
    const msgEl = document.getElementById('licMessage');
    const result = await verifyKey(rawKey);
    if (!result.valid) {
      if (msgEl) {
        msgEl.style.color = '#b91c1c';
        msgEl.textContent = '❌ ' + result.reason;
      }
      return false;
    }

    const cleanKey = rawKey.trim();
    localStorage.setItem(STORAGE_LICENSE, cleanKey);
    if (window.NQDB) {
      await window.NQDB.setSetting('licenseKey', cleanKey);
    }

    await evaluateStatus();
    if (msgEl) {
      msgEl.style.color = '#15803d';
      msgEl.textContent = `✅ Kích hoạt thành công ${currentStatus.planLabel}!`;
    }
    const input = document.getElementById('licKeyInput');
    if (input) input.value = '';
    setTimeout(() => closeModal(), 1200);
    return true;
  }

  function bindEvents() {
    const topBadge = document.getElementById('licenseTopBadge');
    if (topBadge) topBadge.addEventListener('click', openModal);

    const btnOpenFromReport = document.getElementById('btnOpenLicenseModal');
    if (btnOpenFromReport) btnOpenFromReport.addEventListener('click', openModal);

    const btnClose = document.getElementById('btnCloseLicenseModal');
    if (btnClose) btnClose.addEventListener('click', closeModal);

    const btnCopyDevice = document.getElementById('btnCopyDeviceId');
    if (btnCopyDevice) {
      btnCopyDevice.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(currentStatus.deviceId);
        } catch {}
        const msgEl = document.getElementById('licMessage');
        if (msgEl) {
          msgEl.style.color = '#1d4ed8';
          msgEl.textContent = `📋 Đã sao chép Mã máy: ${currentStatus.deviceId}`;
        }
      });
    }

    const form = document.getElementById('licenseForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const keyVal = document.getElementById('licKeyInput').value;
        await activateKey(keyVal);
      });
    }
  }

  window.NQLicense = {
    async init() {
      bindEvents();
      return evaluateStatus();
    },
    openModal,
    closeModal,
    getStatus: () => currentStatus
  };
})();
