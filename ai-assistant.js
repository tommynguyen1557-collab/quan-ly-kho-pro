(function () {
  const API_KEY_STORAGE = 'nq_ai_gemini_api_key';
  let extractedItems = [];
  let pendingAction = null;
  let selectedImageBase64 = null;
  let selectedImageMime = 'image/jpeg';

  function injectStyles() {
    if (document.getElementById('nq-ai-styles')) return;
    const style = document.createElement('style');
    style.id = 'nq-ai-styles';
    style.textContent = `
      .nq-ai-fab {
        position: fixed;
        right: 22px;
        bottom: 24px;
        z-index: 45;
        background: linear-gradient(135deg, #2563eb 0%, #7c3aed 100%);
        color: #fff;
        border: none;
        border-radius: 999px;
        padding: 13px 18px;
        font-size: 14px;
        font-weight: 800;
        cursor: pointer;
        box-shadow: 0 10px 26px rgba(37, 99, 235, 0.38);
        display: inline-flex;
        align-items: center;
        gap: 8px;
        transition: transform 0.15s;
      }
      .nq-ai-fab:hover { transform: translateY(-2px); }
      @media (max-width: 820px) {
        .nq-ai-fab { bottom: 78px; right: 14px; padding: 11px 15px; font-size: 13px; }
      }
      .nq-ai-tabs { display: flex; gap: 8px; margin-bottom: 14px; }
      .nq-ai-tab {
        flex: 1; padding: 10px; border-radius: 10px; border: 2px solid #e2e8f0;
        background: #fff; font-weight: 700; font-size: 13px; cursor: pointer;
      }
      .nq-ai-tab.active { border-color: #2563eb; background: #eff6ff; color: #1d4ed8; }
      .nq-ai-chatlog {
        background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px;
        padding: 12px; height: 240px; overflow-y: auto; display: flex;
        flex-direction: column; gap: 10px; margin-bottom: 12px;
      }
      .nq-ai-msg {
        max-width: 88%; padding: 9px 13px; border-radius: 12px;
        font-size: 13.5px; line-height: 1.45; white-space: pre-line;
      }
      .nq-ai-msg.bot { background: #fff; border: 1px solid #e2e8f0; align-self: flex-start; }
      .nq-ai-msg.user { background: #1d4ed8; color: #fff; align-self: flex-end; }
      .nq-ai-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
      .nq-ai-chip {
        background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;
        border-radius: 999px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      .nq-ai-input-row { display: flex; gap: 8px; align-items: center; }
      .nq-ai-mic-btn {
        width: 42px; height: 42px; border-radius: 10px; border: 1px solid #cbd5e1;
        background: #fff; font-size: 18px; cursor: pointer; flex-shrink: 0;
      }
      .nq-ai-mic-btn.listening { background: #fee2e2; border-color: #ef4444; animation: nqPulse 1s infinite; }
      @keyframes nqPulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }
      .nq-ai-confirm-card {
        background: #fefce8; border: 2px solid #eab308; border-radius: 12px;
        padding: 12px; margin-bottom: 12px; font-size: 13.5px; display: none;
      }
      .nq-ai-upload-box {
        border: 2px dashed #93c5fd; background: #f8fbff; border-radius: 12px;
        padding: 16px; text-align: center; margin-bottom: 12px;
      }
      .nq-ai-preview-img { max-height: 160px; max-width: 100%; border-radius: 8px; margin-top: 10px; display: none; }
      .nq-ai-mini-table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 10px; }
      .nq-ai-mini-table th, .nq-ai-mini-table td { border-bottom: 1px solid #e2e8f0; padding: 6px 4px; text-align: left; }
      .nq-ai-mini-table input { padding: 5px 6px; font-size: 12.5px; }
    `;
    document.head.appendChild(style);
  }

  function injectUI() {
    if (document.getElementById('nqAiModal')) return;

    const fab = document.createElement('button');
    fab.id = 'nqAiFab';
    fab.className = 'nq-ai-fab';
    fab.innerHTML = '✨ Trợ lý AI';
    document.body.appendChild(fab);

    const modal = document.createElement('div');
    modal.id = 'nqAiModal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="modal" style="max-width:620px;">
        <div class="card-header" style="margin-bottom:10px;">
          <div class="card-title">✨ Trợ lý AI — NQ Quản Lí Kho</div>
          <button type="button" class="btn btn-outline btn-sm" id="btnCloseAiModal">Đóng</button>
        </div>

        <div class="nq-ai-tabs">
          <button type="button" class="nq-ai-tab active" data-aitab="voice">🎙️ Giọng nói & Hỏi nhanh</button>
          <button type="button" class="nq-ai-tab" data-aitab="ocr">📸 Chụp hóa đơn nhập kho</button>
        </div>

        <!-- TAB 1: VOICE & SMART CHAT -->
        <div id="aiTabVoice">
          <div class="nq-ai-chatlog" id="nqAiChatLog">
            <div class="nq-ai-msg bot">Chào bạn! Mình là Trợ lý NQ. Bạn có thể bấm nút 🎙️ để nói hoặc gõ lệnh nhanh như:\n• "Hôm nay lãi bao nhiêu?"\n• "Hàng nào sắp hết?"\n• "Bán 2 sản phẩm mẫu A"\n• "Chi 50k tiền điện"</div>
          </div>

          <div class="nq-ai-confirm-card" id="nqAiConfirmCard"></div>

          <div class="nq-ai-chips">
            <button type="button" class="nq-ai-chip" data-prompt="Hôm nay lãi bao nhiêu?">💰 Lãi hôm nay</button>
            <button type="button" class="nq-ai-chip" data-prompt="Món nào sắp hết hàng?">⚠️ Hàng sắp hết</button>
            <button type="button" class="nq-ai-chip" data-prompt="Tổng tồn kho hiện tại">📦 Tổng tồn kho</button>
            <button type="button" class="nq-ai-chip" data-prompt="Chi 50k tiền ship hàng">🧾 Thử lệnh chi 50k</button>
          </div>

          <div class="nq-ai-input-row">
            <button type="button" class="nq-ai-mic-btn" id="btnAiMic" title="Bấm để nói tiếng Việt">🎙️</button>
            <input type="text" id="nqAiInput" placeholder="Nói hoặc gõ lệnh (VD: Bán 2 sản phẩm A)..." />
            <button type="button" class="btn btn-primary" id="btnAiSend">Gửi</button>
          </div>
        </div>

        <!-- TAB 2: OCR INVOICE SCAN -->
        <div id="aiTabOcr" style="display:none;">
          <details style="margin-bottom:12px; font-size:13px; background:#f8fafc; padding:10px; border-radius:8px; border:1px solid #e2e8f0;">
            <summary style="cursor:pointer; font-weight:700; color:#1d4ed8;">⚙️ Cấu hình Gemini AI Key (Miễn phí - dùng để đọc ảnh thật)</summary>
            <div style="margin-top:8px;">
              <p style="font-size:12px; color:#64748b; margin-bottom:6px;">
                Lấy Key miễn phí tại <strong>aistudio.google.com/apikey</strong> rồi dán vào đây (Key chỉ lưu trên máy bạn):
              </p>
              <div style="display:flex; gap:6px;">
                <input type="password" id="nqGeminiApiKey" placeholder="AIzaSy..." />
                <button type="button" class="btn btn-primary btn-sm" id="btnSaveGeminiKey">Lưu Key</button>
              </div>
            </div>
          </details>

          <div class="nq-ai-upload-box">
            <p style="font-size:13.5px; font-weight:600; margin-bottom:8px;">Chụp hoặc chọn ảnh hóa đơn nhập hàng từ nhà cung cấp</p>
            <input type="file" id="nqOcrFileInput" accept="image/*" style="display:none;" />
            <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" id="btnPickOcrImage">📷 Chọn / Chụp ảnh hóa đơn</button>
              <button type="button" class="btn btn-outline btn-sm" id="btnRunOcrDemo">🧪 Chạy thử hóa đơn mẫu</button>
            </div>
            <img id="nqOcrPreviewImg" class="nq-ai-preview-img" alt="Xem trước hóa đơn" />
            <div style="margin-top:10px;">
              <button type="button" class="btn btn-success btn-sm" id="btnAnalyzeInvoice" style="display:none;">✨ Phân tích hóa đơn bằng AI</button>
            </div>
            <div id="nqOcrStatus" style="font-size:12.5px; color:#475569; margin-top:8px;"></div>
          </div>

          <div id="nqOcrResultArea" style="display:none;">
            <strong style="font-size:13.5px;">Danh sách hàng AI đọc được (bạn có thể sửa trước khi nhập):</strong>
            <div class="table-wrap">
              <table class="nq-ai-mini-table">
                <thead>
                  <tr>
                    <th>Tên sản phẩm</th>
                    <th style="width:65px;">ĐVT</th>
                    <th style="width:65px;">SL</th>
                    <th style="width:105px;">Giá nhập</th>
                    <th style="width:40px;">Xóa</th>
                  </tr>
                </thead>
                <tbody id="nqOcrTableBody"></tbody>
              </table>
            </div>
            <div style="display:flex; justify-content:flex-end; margin-top:12px;">
              <button type="button" class="btn btn-primary" id="btnCommitOcrImport">📥 Nhập tất cả vào kho ngay</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  function fmtVND(n) {
    return (Number(n) || 0).toLocaleString('vi-VN') + ' ₫';
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function norm(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .trim();
  }

  function parseVietnameseAmount(text) {
    const t = text.toLowerCase().replace(/,/g, '.');
    const trMatch = t.match(/(\d+(?:\.\d+)?)\s*(tr|trieu|triệu)/);
    if (trMatch) return Math.round(parseFloat(trMatch[1]) * 1000000);
    const kMatch = t.match(/(\d+(?:\.\d+)?)\s*(k|nghin|nghìn|ngan|ngàn)/);
    if (kMatch) return Math.round(parseFloat(kMatch[1]) * 1000);
    const numMatch = t.match(/(\d[\d\.]{3,})/);
    if (numMatch) return Number(numMatch[1].replace(/\./g, ''));
    return 0;
  }

  function appendChat(role, text) {
    const log = document.getElementById('nqAiChatLog');
    const div = document.createElement('div');
    div.className = 'nq-ai-msg ' + role;
    div.textContent = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  function showConfirmCard(html, actionObj) {
    pendingAction = actionObj;
    const card = document.getElementById('nqAiConfirmCard');
    card.innerHTML =
      html +
      `<div style="display:flex; gap:8px; margin-top:10px;">
        <button type="button" class="btn btn-success btn-sm" id="btnAiConfirmExec">✅ Xác nhận lưu ngay</button>
        <button type="button" class="btn btn-outline btn-sm" id="btnAiConfirmCancel">Hủy</button>
      </div>`;
    card.style.display = 'block';

    document.getElementById('btnAiConfirmCancel').onclick = () => {
      pendingAction = null;
      card.style.display = 'none';
    };
    document.getElementById('btnAiConfirmExec').onclick = executePendingAction;
  }

  async function executePendingAction() {
    if (!pendingAction || !window.NQDB) return;
    const now = Date.now();
    const dStr = todayStr();

    if (pendingAction.type === 'expense') {
      await window.NQDB.add('transactions', {
        type: 'expense',
        totalAmount: pendingAction.amount,
        note: pendingAction.note,
        dateStr: dStr,
        timestamp: now
      });
    } else if (pendingAction.type === 'out' || pendingAction.type === 'in') {
      const prod = await window.NQDB.getById('products', pendingAction.product.id);
      if (!prod) return;
      if (pendingAction.type === 'out' && pendingAction.qty > prod.stock) {
        appendChat('bot', `⚠️ Không thể xuất: "${prod.name}" hiện chỉ còn ${prod.stock} ${prod.unit}.`);
        return;
      }
      prod.stock = pendingAction.type === 'out'
        ? Number(prod.stock) - pendingAction.qty
        : Number(prod.stock) + pendingAction.qty;
      prod.updatedAt = now;
      await window.NQDB.put('products', prod);

      await window.NQDB.add('transactions', {
        type: pendingAction.type,
        productId: prod.id,
        productName: prod.name,
        qty: pendingAction.qty,
        unitPrice: pendingAction.unitPrice,
        costPriceAtSale: prod.costPrice,
        totalAmount: pendingAction.qty * pendingAction.unitPrice,
        note: 'Tạo nhanh qua Trợ lý AI',
        dateStr: dStr,
        timestamp: now
      });
    }

    document.getElementById('nqAiConfirmCard').style.display = 'none';
    pendingAction = null;
    appendChat('bot', '✅ Đã lưu vào hệ thống thành công! Đang đồng bộ lại số liệu màn hình...');
    setTimeout(() => window.location.reload(), 850);
  }

  async function handleCommand(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    appendChat('user', text);

    const nText = norm(text);
    const [products, transactions] = await Promise.all([
      window.NQDB.getAll('products'),
      window.NQDB.getAll('transactions')
    ]);

    // 1. Lệnh chi phí: "chi 50k tiền điện"
    if (/^(chi|tra tien|mua ngoai)\b/.test(nText)) {
      const amount = parseVietnameseAmount(text);
      if (amount > 0) {
        const note = text.replace(/^(chi|trả tiền|tra tien)\s*/i, '').trim();
        appendChat('bot', `Mình đã hiểu lệnh ghi chi phí ${fmtVND(amount)}. Bạn bấm xác nhận bên dưới nhé:`);
        showConfirmCard(
          `<strong>🧾 Xác nhận khoản chi phí:</strong><br/>Số tiền: <strong style="color:#b45309;">${fmtVND(amount)}</strong><br/>Nội dung: ${note}`,
          { type: 'expense', amount, note }
        );
        return;
      }
    }

    // 2. Lệnh xuất bán / nhập kho: "bán 2 sản phẩm mẫu A" hoặc "nhập 10 nước khoáng"
    const txMatch = nText.match(/^(ban|xuat|nhap)\s+(\d+)\s+(.+)$/);
    if (txMatch) {
      const actionType = txMatch[1] === 'nhap' ? 'in' : 'out';
      const qty = Number(txMatch[2]) || 1;
      const searchPart = txMatch[3].trim();

      let bestProd = null;
      let bestScore = 0;
      products.forEach((p) => {
        const pNorm = norm(p.name + ' ' + p.sku);
        if (pNorm.includes(searchPart)) {
          bestScore = 100;
          bestProd = p;
        } else {
          const words = searchPart.split(/\s+/).filter((w) => w.length > 1);
          const hit = words.filter((w) => pNorm.includes(w)).length;
          if (hit > bestScore) {
            bestScore = hit;
            bestProd = p;
          }
        }
      });

      if (bestProd && bestScore > 0) {
        const unitPrice = actionType === 'out' ? bestProd.sellPrice : bestProd.costPrice;
        const label = actionType === 'out' ? 'Phiếu xuất bán' : 'Phiếu nhập kho';
        appendChat('bot', `Đã tìm thấy sản phẩm "${bestProd.name}". Bạn kiểm tra rồi bấm Xác nhận bên dưới:`);
        showConfirmCard(
          `<strong>${actionType === 'out' ? '💸' : '📥'} Xác nhận ${label}:</strong><br/>Hàng hóa: <strong>${bestProd.name}</strong> (Tồn hiện tại: ${bestProd.stock})<br/>Số lượng: <strong>${qty} ${bestProd.unit}</strong> × ${fmtVND(unitPrice)} = <strong style="color:#1d4ed8;">${fmtVND(qty * unitPrice)}</strong>`,
          { type: actionType, product: bestProd, qty, unitPrice }
        );
        return;
      } else {
        appendChat('bot', `Mình chưa tìm thấy sản phẩm nào khớp với "${txMatch[3]}" trong kho. Bạn kiểm tra lại tên hàng trong mục Kho hàng nhé.`);
        return;
      }
    }

    // 3. Hỏi báo cáo hôm nay
    if (nText.includes('lai') || nText.includes('doanh thu') || nText.includes('hom nay') || nText.includes('bao cao')) {
      const today = todayStr();
      const dayTx = transactions.filter((t) => t.dateStr === today);
      let rev = 0, cogs = 0, exp = 0, count = 0;
      dayTx.forEach((t) => {
        if (t.type === 'out') { rev += t.totalAmount; cogs += (t.costPriceAtSale || 0) * (t.qty || 0); count++; }
        else if (t.type === 'expense') exp += t.totalAmount;
      });
      const profit = rev - cogs - exp;
      appendChat(
        'bot',
        `📊 Báo cáo nhanh hôm nay (${today}):\n• Số đơn bán: ${count} đơn\n• Doanh thu: ${fmtVND(rev)}\n• Giá vốn hàng: ${fmtVND(cogs)}\n• Chi phí khác: ${fmtVND(exp)}\n👉 Thực lãi cầm tay: ${fmtVND(profit)}`
      );
      return;
    }

    // 4. Hỏi hàng sắp hết / hết hàng
    if (nText.includes('sap het') || nText.includes('het hang') || nText.includes('canh bao')) {
      const low = products.filter((p) => Number(p.stock) <= Number(p.minStock || 5));
      if (low.length === 0) {
        appendChat('bot', '✅ Tuyệt vời! Hiện tại không có mặt hàng nào sắp hết hay về 0.');
      } else {
        const lines = low.slice(0, 8).map((p) => `• ${p.name}: còn ${p.stock} ${p.unit}`);
        appendChat('bot', `⚠️ Có ${low.length} mặt hàng cần nhập thêm:\n` + lines.join('\n'));
      }
      return;
    }

    // 5. Hỏi tồn kho tổng
    if (nText.includes('ton kho') || nText.includes('tong kho') || nText.includes('bao nhieu hang')) {
      const totalQty = products.reduce((s, p) => s + (Number(p.stock) || 0), 0);
      const totalVal = products.reduce((s, p) => s + (Number(p.stock) || 0) * (Number(p.costPrice) || 0), 0);
      appendChat('bot', `📦 Tình hình kho hiện tại:\n• Tổng số mã hàng: ${products.length} mã\n• Tổng số lượng tồn: ${totalQty} đơn vị\n• Tổng giá trị vốn tồn kho: ${fmtVND(totalVal)}`);
      return;
    }

    appendChat(
      'bot',
      'Mình chưa rõ ý lệnh này. Bạn hãy thử nói/gõ theo mẫu ngắn gọn:\n• "Hôm nay lãi bao nhiêu?"\n• "Món nào sắp hết hàng?"\n• "Bán 2 [tên sản phẩm]"\n• "Nhập 10 [tên sản phẩm]"\n• "Chi 50k tiền điện"'
    );
  }

  function startVoiceInput() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      appendChat('bot', 'Trình duyệt này chưa hỗ trợ nhận diện giọng nói trực tiếp. Bạn hãy dùng Chrome/Edge hoặc gõ lệnh vào ô bên dưới nhé.');
      return;
    }
    const micBtn = document.getElementById('btnAiMic');
    const rec = new SpeechRec();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    micBtn.classList.add('listening');
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      document.getElementById('nqAiInput').value = transcript;
      handleCommand(transcript);
    };
    rec.onerror = () => {
      appendChat('bot', 'Không nghe rõ giọng nói hoặc chưa cấp quyền Micro. Bạn thử bấm lại nút 🎙️ nhé.');
    };
    rec.onend = () => micBtn.classList.remove('listening');
    rec.start();
  }

  // ===================== OCR INVOICE SCANNING =====================
  function renderOcrTable() {
    const tbody = document.getElementById('nqOcrTableBody');
    const area = document.getElementById('nqOcrResultArea');
    if (extractedItems.length === 0) {
      area.style.display = 'none';
      return;
    }
    area.style.display = 'block';
    tbody.innerHTML = extractedItems
      .map(
        (item, idx) => `
      <tr>
        <td><input type="text" value="${String(item.name || '').replace(/"/g, '&quot;')}" onchange="window.NQAI.updateRow(${idx}, 'name', this.value)" /></td>
        <td><input type="text" value="${String(item.unit || 'Cái').replace(/"/g, '&quot;')}" onchange="window.NQAI.updateRow(${idx}, 'unit', this.value)" /></td>
        <td><input type="number" min="1" value="${Number(item.qty) || 1}" onchange="window.NQAI.updateRow(${idx}, 'qty', Number(this.value))" /></td>
        <td><input type="number" min="0" step="1000" value="${Number(item.costPrice) || 0}" onchange="window.NQAI.updateRow(${idx}, 'costPrice', Number(this.value))" /></td>
        <td><button type="button" class="btn btn-danger btn-sm" onclick="window.NQAI.removeRow(${idx})">✕</button></td>
      </tr>
    `
      )
      .join('');
  }

  async function analyzeInvoiceWithGemini() {
    const apiKey = (localStorage.getItem(API_KEY_STORAGE) || '').trim();
    const statusEl = document.getElementById('nqOcrStatus');
    if (!apiKey) {
      statusEl.innerHTML = '⚠️ Bạn chưa lưu Gemini AI Key. Hãy mở mục <strong>⚙️ Cấu hình Gemini AI Key</strong> ở trên (hoặc bấm nút <strong>🧪 Chạy thử hóa đơn mẫu</strong> để xem thử).';
      return;
    }
    if (!selectedImageBase64) {
      statusEl.textContent = 'Vui lòng chọn hoặc chụp ảnh hóa đơn trước.';
      return;
    }

    statusEl.textContent = '⏳ AI đang đọc và bóc tách từng dòng trên hóa đơn...';
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const prompt =
        'Đọc ảnh hóa đơn nhập hàng này và trả về DUY NHẤT một mảng JSON chuẩn (không kèm chữ giải thích hay markdown). Mỗi phần tử có dạng: {"name":"Tên hàng","unit":"Đơn vị tính","qty":1,"costPrice":10000}. Lưu ý costPrice là đơn giá 1 đơn vị tính bằng số nguyên VNĐ.';

      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: selectedImageMime, data: selectedImageBase64 } }
              ]
            }
          ]
        })
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error((data.error && data.error.message) || 'Lỗi kết nối Gemini API');
      }

      const rawOut = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const jsonMatch = rawOut.match(/\[[\s\S]*\]/);
      if (!jsonMatch) throw new Error('Không tìm thấy danh sách hàng hóa trong ảnh này.');

      const items = JSON.parse(jsonMatch[0]);
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error('Không đọc được dòng sản phẩm nào.');
      }
      extractedItems = items;
      renderOcrTable();
      statusEl.textContent = `✅ AI đã đọc xong ${items.length} mặt hàng! Kiểm tra lại rồi bấm nút Nhập tất cả vào kho.`;
    } catch (err) {
      statusEl.textContent = '❌ Lỗi đọc hóa đơn: ' + err.message;
    }
  }

  async function commitOcrImport() {
    if (extractedItems.length === 0 || !window.NQDB) return;
    const products = await window.NQDB.getAll('products');
    const now = Date.now();
    const dStr = todayStr();

    for (const row of extractedItems) {
      const name = String(row.name || '').trim();
      const qty = Number(row.qty) || 0;
      const costPrice = Number(row.costPrice) || 0;
      const unit = String(row.unit || 'Cái').trim();
      if (!name || qty <= 0) continue;

      let existing = products.find((p) => norm(p.name) === norm(name));
      let prodId;

      if (existing) {
        existing.stock = Number(existing.stock) + qty;
        if (costPrice > 0) existing.costPrice = costPrice;
        existing.updatedAt = now;
        await window.NQDB.put('products', existing);
        prodId = existing.id;
      } else {
        const sellSuggest = Math.round((costPrice * 1.3) / 1000) * 1000;
        const newProd = {
          sku: 'AI' + String(Math.floor(1000 + Math.random() * 9000)),
          name,
          unit,
          extraField: 'Nhập từ hóa đơn AI',
          costPrice,
          sellPrice: sellSuggest || costPrice,
          stock: qty,
          minStock: 5,
          createdAt: now
        };
        prodId = await window.NQDB.add('products', newProd);
        newProd.id = prodId;
        products.push(newProd);
      }

      await window.NQDB.add('transactions', {
        type: 'in',
        productId: prodId,
        productName: name,
        qty,
        unitPrice: costPrice,
        costPriceAtSale: costPrice,
        totalAmount: qty * costPrice,
        note: 'Nhập hàng loạt từ Hóa đơn AI',
        dateStr: dStr,
        timestamp: now
      });
    }

    extractedItems = [];
    document.getElementById('nqOcrStatus').textContent = '✅ Đã nhập toàn bộ hóa đơn vào kho thành công!';
    setTimeout(() => window.location.reload(), 800);
  }

  window.NQAI = {
    updateRow(idx, field, val) {
      if (extractedItems[idx]) extractedItems[idx][field] = val;
    },
    removeRow(idx) {
      extractedItems.splice(idx, 1);
      renderOcrTable();
    }
  };

  function bindEvents() {
    const modal = document.getElementById('nqAiModal');
    document.getElementById('nqAiFab').onclick = () => modal.classList.add('open');
    document.getElementById('btnCloseAiModal').onclick = () => modal.classList.remove('open');

    document.querySelectorAll('.nq-ai-tab').forEach((tab) => {
      tab.onclick = () => {
        document.querySelectorAll('.nq-ai-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById('aiTabVoice').style.display = tab.dataset.aitab === 'voice' ? 'block' : 'none';
        document.getElementById('aiTabOcr').style.display = tab.dataset.aitab === 'ocr' ? 'block' : 'none';
      };
    });

    document.getElementById('btnAiSend').onclick = () => {
      const inp = document.getElementById('nqAiInput');
      const val = inp.value;
      inp.value = '';
      handleCommand(val);
    };
    document.getElementById('nqAiInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('btnAiSend').click();
      }
    });
    document.getElementById('btnAiMic').onclick = startVoiceInput;

    document.querySelectorAll('.nq-ai-chip').forEach((chip) => {
      chip.onclick = () => handleCommand(chip.dataset.prompt);
    });

    // OCR events
    const savedKey = localStorage.getItem(API_KEY_STORAGE) || '';
    document.getElementById('nqGeminiApiKey').value = savedKey;
    document.getElementById('btnSaveGeminiKey').onclick = () => {
      localStorage.setItem(API_KEY_STORAGE, document.getElementById('nqGeminiApiKey').value.trim());
      document.getElementById('nqOcrStatus').textContent = '✅ Đã lưu Gemini AI Key trên thiết bị này.';
    };

    document.getElementById('btnPickOcrImage').onclick = () => {
      document.getElementById('nqOcrFileInput').click();
    };

    document.getElementById('nqOcrFileInput').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      selectedImageMime = file.type || 'image/jpeg';
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result;
        selectedImageBase64 = dataUrl.split(',')[1];
        const img = document.getElementById('nqOcrPreviewImg');
        img.src = dataUrl;
        img.style.display = 'inline-block';
        document.getElementById('btnAnalyzeInvoice').style.display = 'inline-flex';
        document.getElementById('nqOcrStatus').textContent = 'Đã chọn ảnh. Bấm nút xanh "✨ Phân tích hóa đơn bằng AI" để đọc.';
      };
      reader.readAsDataURL(file);
    };

    document.getElementById('btnAnalyzeInvoice').onclick = analyzeInvoiceWithGemini;

    document.getElementById('btnRunOcrDemo').onclick = () => {
      extractedItems = [
        { name: 'Nước khoáng Lavie 500ml', unit: 'Thùng', qty: 5, costPrice: 85000 },
        { name: 'Sản phẩm mẫu A (Bán chạy)', unit: 'Cái', qty: 10, costPrice: 120000 }
      ];
      renderOcrTable();
      document.getElementById('nqOcrStatus').textContent = '🧪 Đã nạp mẫu 2 dòng hóa đơn để bạn test bấm "Nhập tất cả vào kho ngay".';
    };

    document.getElementById('btnCommitOcrImport').onclick = commitOcrImport;
  }

  document.addEventListener('DOMContentLoaded', () => {
    injectStyles();
    injectUI();
    bindEvents();
  });
})();
