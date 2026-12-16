(function () {
  // ===================== 1. ÂM THANH BÍP KHI QUÉT MÃ =====================
  function playBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1800;
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.13);
    } catch {}
  }

  // ===================== 2. QUÉT MÃ VẠCH BẰNG CAMERA =====================
  let activeStream = null;
  let scanInterval = null;
  let html5Scanner = null;
  let onScanSuccessCallback = null;

  async function loadHtml5QrScript() {
    if (window.Html5Qrcode) return true;
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  }

  async function stopScanner() {
    if (scanInterval) {
      clearInterval(scanInterval);
      scanInterval = null;
    }
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
    const videoEl = document.getElementById('nativeScannerVideo');
    if (videoEl) videoEl.srcObject = null;

    if (html5Scanner) {
      try {
        await html5Scanner.stop();
        html5Scanner.clear();
      } catch {}
      html5Scanner = null;
    }

    const modal = document.getElementById('scannerModal');
    if (modal) modal.classList.remove('open');
  }

  function handleDetectedCode(code) {
    const clean = String(code || '').trim();
    if (!clean) return;
    playBeep();
    const cb = onScanSuccessCallback;
    stopScanner();
    if (typeof cb === 'function') cb(clean);
  }

  async function openScanner(onDetected) {
    onScanSuccessCallback = onDetected;
    const modal = document.getElementById('scannerModal');
    const statusEl = document.getElementById('scannerStatusText');
    const nativeWrap = document.getElementById('nativeScannerWrap');
    const fallbackWrap = document.getElementById('html5QrReader');
    const videoEl = document.getElementById('nativeScannerVideo');

    if (!modal) return;
    modal.classList.add('open');
    statusEl.textContent = 'Đang khởi động camera... Vui lòng bấm "Cho phép" nếu trình duyệt hỏi quyền Camera.';
    nativeWrap.style.display = 'none';
    fallbackWrap.style.display = 'none';
    fallbackWrap.innerHTML = '';

    // Ưu tiên 1: Bộ giải mã Native BarcodeDetector (chạy Offline 100% siêu nhanh)
    let useNative = false;
    let supportedFormats = [];
    if ('BarcodeDetector' in window) {
      try {
        const allFormats = await window.BarcodeDetector.getSupportedFormats();
        const wanted = ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'];
        supportedFormats = wanted.filter((f) => allFormats.includes(f));
        if (supportedFormats.length > 0) useNative = true;
      } catch {}
    }

    if (useNative) {
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        videoEl.srcObject = activeStream;
        await videoEl.play();
        nativeWrap.style.display = 'block';
        statusEl.textContent = 'Đưa mã vạch hoặc mã QR vào giữa khung camera...';

        const detector = new window.BarcodeDetector({ formats: supportedFormats });
        scanInterval = setInterval(async () => {
          if (!activeStream || videoEl.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoEl);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              handleDetectedCode(barcodes[0].rawValue);
            }
          } catch {}
        }, 180);
        return;
      } catch (err) {
        statusEl.textContent = 'Không thể mở camera trực tiếp (' + err.message + '). Đang thử chế độ dự phòng...';
      }
    }

    // Ưu tiên 2: Thư viện dự phòng html5-qrcode (cho iPhone Safari / Firefox)
    const loaded = await loadHtml5QrScript();
    if (!loaded || !window.Html5Qrcode) {
      statusEl.innerHTML =
        'Trình duyệt này cần có mạng 1 lần để tải bộ đọc camera dự phòng. Hiện tại bạn vẫn có thể <strong>dùng máy quét USB cầm tay</strong> hoặc gõ tay mã vạch bình thường.';
      return;
    }

    try {
      fallbackWrap.style.display = 'block';
      html5Scanner = new window.Html5Qrcode('html5QrReader');
      await html5Scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 150 } },
        (decodedText) => handleDetectedCode(decodedText),
        () => {}
      );
      statusEl.textContent = 'Đưa mã vạch hoặc mã QR vào khung hình...';
    } catch (err) {
      statusEl.textContent =
        'Không thể truy cập Camera. Hãy kiểm tra quyền Camera của trình duyệt hoặc nhập mã trực tiếp.';
    }
  }

  // ===================== 3. IN HÓA ĐƠN (K80 / K58 / A4) =====================
  let currentPrintData = null;
  let currentPaperSize = 'k80';

  function fmtMoney(n) {
    return (Number(n) || 0).toLocaleString('vi-VN') + ' ₫';
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildReceiptHtml(data, paper) {
    const isThermal = paper === 'k80' || paper === 'k58';
    const widthCss = paper === 'k58' ? '56mm' : paper === 'k80' ? '76mm' : '100%';
    const fontSize = paper === 'k58' ? '11px' : paper === 'k80' ? '12.5px' : '14px';

    const title = data.tx.type === 'in' ? 'PHIẾU NHẬP KHO' : 'HÓA ĐƠN BÁN HÀNG';
    const codePrefix = data.tx.type === 'in' ? 'PN' : 'HD';
    const receiptNo = `${codePrefix}${String(data.tx.id || 1).padStart(5, '0')}`;
    const dt = new Date(data.tx.timestamp).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    return `
      <div style="width:${widthCss}; max-width:${isThermal ? widthCss : '680px'}; margin:0 auto; font-family:system-ui,-apple-system,sans-serif; color:#0f172a; font-size:${fontSize}; line-height:1.45; background:#fff; padding:${isThermal ? '6px' : '18px'};">
        <div style="text-align:center; border-bottom:1px dashed #334155; padding-bottom:8px; margin-bottom:10px;">
          <div style="font-size:${paper === 'k58' ? '14px' : '17px'}; font-weight:800; text-transform:uppercase;">${esc(data.shopName)}</div>
          ${data.shopAddress ? `<div style="font-size:0.9em; color:#334155;">Đ/c: ${esc(data.shopAddress)}</div>` : ''}
          ${data.shopPhone ? `<div style="font-size:0.9em; color:#334155;">ĐT: ${esc(data.shopPhone)}</div>` : ''}
        </div>

        <div style="text-align:center; font-weight:800; font-size:1.15em; margin-bottom:6px;">${title}</div>
        <div style="display:flex; justify-content:space-between; font-size:0.9em; margin-bottom:8px; color:#334155;">
          <span>Số: <strong>${receiptNo}</strong></span>
          <span>${dt}</span>
        </div>

        <table style="width:100%; border-collapse:collapse; margin-bottom:10px; font-size:0.95em;">
          <thead>
            <tr style="border-top:1px dashed #334155; border-bottom:1px dashed #334155;">
              <th style="text-align:left; padding:5px 2px;">Tên hàng</th>
              <th style="text-align:center; padding:5px 2px;">SL</th>
              <th style="text-align:right; padding:5px 2px;">Đ.Giá</th>
              <th style="text-align:right; padding:5px 2px;">T.Tiền</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="padding:6px 2px; font-weight:600;">${esc(data.tx.productName)}</td>
              <td style="text-align:center; padding:6px 2px;">${data.tx.qty}</td>
              <td style="text-align:right; padding:6px 2px;">${(Number(data.tx.unitPrice) || 0).toLocaleString('vi-VN')}</td>
              <td style="text-align:right; padding:6px 2px; font-weight:700;">${(Number(data.tx.totalAmount) || 0).toLocaleString('vi-VN')}</td>
            </tr>
          </tbody>
        </table>

        <div style="border-top:1px dashed #334155; padding-top:8px; display:flex; justify-content:space-between; align-items:center; font-size:1.15em; font-weight:800;">
          <span>TỔNG CỘNG:</span>
          <span>${fmtMoney(data.tx.totalAmount)}</span>
        </div>

        ${data.tx.note ? `<div style="margin-top:8px; font-size:0.9em;"><strong>Ghi chú:</strong> ${esc(data.tx.note)}</div>` : ''}

        <div style="text-align:center; border-top:1px dashed #94a3b8; margin-top:12px; padding-top:8px; font-size:0.85em; color:#475569;">
          <div>Cảm ơn Quý khách và hẹn gặp lại!</div>
          <div style="margin-top:2px; font-size:0.85em;">Quản lý bởi NQ Quản Lí Kho</div>
        </div>
      </div>
    `;
  }

  function renderPrintPreview() {
    if (!currentPrintData) return;
    const container = document.getElementById('printPreviewContainer');
    if (container) {
      container.innerHTML = buildReceiptHtml(currentPrintData, currentPaperSize);
    }
    document.querySelectorAll('[data-paper]').forEach((btn) => {
      btn.className =
        btn.dataset.paper === currentPaperSize ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm';
    });
  }

  function openPrintModal(tx, shopInfo) {
    if (!tx || tx.type === 'expense') return;
    currentPrintData = {
      tx,
      shopName: (shopInfo && shopInfo.shopName) || 'NQ Quản Lí Kho',
      shopPhone: (shopInfo && shopInfo.shopPhone) || '',
      shopAddress: (shopInfo && shopInfo.shopAddress) || ''
    };
    renderPrintPreview();
    const modal = document.getElementById('printModal');
    if (modal) modal.classList.add('open');
  }

  function closePrintModal() {
    const modal = document.getElementById('printModal');
    if (modal) modal.classList.remove('open');
  }

  function executePrint() {
    if (!currentPrintData) return;
    const htmlBody = buildReceiptHtml(currentPrintData, currentPaperSize);
    const pageRule =
      currentPaperSize === 'k58'
        ? '@page { size: 58mm auto; margin: 1mm; }'
        : currentPaperSize === 'k80'
          ? '@page { size: 80mm auto; margin: 2mm; }'
          : '@page { size: A5 portrait; margin: 10mm; }';

    const oldFrame = document.getElementById('nqPrintFrame');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'nqPrintFrame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>In Hóa Đơn</title><style>${pageRule} body { margin:0; padding:0; }</style></head><body>${htmlBody}</body></html>`);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    }, 250);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const closeScanBtn = document.getElementById('btnCloseScannerModal');
    if (closeScanBtn) closeScanBtn.addEventListener('click', stopScanner);

    const closePrintBtn = document.getElementById('btnClosePrintModal');
    if (closePrintBtn) closePrintBtn.addEventListener('click', closePrintModal);

    const doPrintBtn = document.getElementById('btnExecutePrint');
    if (doPrintBtn) doPrintBtn.addEventListener('click', executePrint);

    document.querySelectorAll('[data-paper]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentPaperSize = btn.dataset.paper;
        renderPrintPreview();
      });
    });
  });

  window.NQTools = {
    openScanner,
    stopScanner,
    openPrintModal,
    closePrintModal
  };
})();
