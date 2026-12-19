(function () {
  const BANK_STORAGE_KEY = 'nq_kho_bank_config';
  const BANKS = [
    { id: 'VCB', name: 'Vietcombank' },
    { id: 'TCB', name: 'Techcombank' },
    { id: 'MB', name: 'MB Bank (Quân Đội)' },
    { id: 'BIDV', name: 'BIDV' },
    { id: 'ICB', name: 'VietinBank' },
    { id: 'ACB', name: 'ACB' },
    { id: 'VPB', name: 'VPBank' },
    { id: 'TPB', name: 'TPBank' },
    { id: 'VBA', name: 'Agribank' },
    { id: 'STB', name: 'Sacombank' },
    { id: 'VIB', name: 'VIB' },
    { id: 'HDB', name: 'HDBank' },
    { id: 'SHB', name: 'SHB' },
    { id: 'MSB', name: 'MSB' },
    { id: 'OCB', name: 'OCB' },
    { id: 'EIB', name: 'Eximbank' },
    { id: 'LPB', name: 'LPBank' },
    { id: 'CAKE', name: 'CAKE by VPBank' },
    { id: 'TIMO', name: 'Timo by BVBank' }
  ];

  let posState = {
    products: [],
    cart: [], // { productId, sku, name, unit, costPrice, unitPrice, qty, maxStock }
    search: '',
    stockFilter: 'inStock', // 'all' | 'inStock'
    discountType: 'vnd', // 'vnd' | 'percent'
    discountValue: 0,
    paymentMethod: 'cash', // 'cash' | 'transfer' | 'debt'
    cashReceived: 0,
    debtPaid: 0,
    customerName: '',
    customerPhone: '',
    note: '',
    autoPrint: true,
    bankConfig: null,
    dirty: false
  };

  function fmtVND(n) {
    return (Number(n) || 0).toLocaleString('vi-VN') + ' ₫';
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function getBankConfig() {
    if (posState.bankConfig) return posState.bankConfig;
    try {
      const raw = localStorage.getItem(BANK_STORAGE_KEY);
      if (raw) posState.bankConfig = JSON.parse(raw);
    } catch {}
    return posState.bankConfig;
  }

  async function saveBankConfig(cfg) {
    posState.bankConfig = cfg;
    localStorage.setItem(BANK_STORAGE_KEY, JSON.stringify(cfg));
    if (window.NQDB) {
      await window.NQDB.setSetting('bankConfig', cfg);
    }
  }

  function buildVietQrUrl(bankCfg, amount, addInfo) {
    if (!bankCfg || !bankCfg.bankId || !bankCfg.accountNo) return '';
    const cleanAcc = String(bankCfg.accountNo).replace(/\s+/g, '');
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    const params = new URLSearchParams();
    if (amt > 0) params.set('amount', String(amt));
    if (addInfo) params.set('addInfo', addInfo);
    if (bankCfg.accountName) params.set('accountName', bankCfg.accountName);
    return `https://img.vietqr.io/image/${encodeURIComponent(bankCfg.bankId)}-${encodeURIComponent(cleanAcc)}-compact2.png?${params.toString()}`;
  }

  function injectStyles() {
    if (document.getElementById('nq-pos-styles')) return;
    const style = document.createElement('style');
    style.id = 'nq-pos-styles';
    style.textContent = `
      .pos-layout {
        display: grid;
        grid-template-columns: minmax(0, 1.35fr) minmax(340px, 1fr);
        gap: 18px;
        align-items: start;
      }
      @media (max-width: 1024px) {
        .pos-layout { grid-template-columns: 1fr; }
      }
      .pos-panel {
        background: #fff;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        padding: 16px;
        box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
      }
      .pos-search-bar {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .pos-search-bar input { flex: 1; min-width: 190px; }
      .pos-filter-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .pos-product-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
        gap: 10px;
        max-height: 620px;
        overflow-y: auto;
        padding-right: 2px;
      }
      .pos-prod-card {
        border: 2px solid #e2e8f0;
        border-radius: 12px;
        padding: 12px;
        background: #fff;
        cursor: pointer;
        transition: all 0.14s;
        display: flex;
        flex-direction: column;
        gap: 6px;
        position: relative;
      }
      .pos-prod-card:hover {
        border-color: #2563eb;
        background: #f8fbff;
        transform: translateY(-1px);
      }
      .pos-prod-card.in-cart {
        border-color: #1d4ed8;
        background: #eff6ff;
      }
      .pos-prod-card.out-of-stock {
        opacity: 0.55;
        background: #f8fafc;
        cursor: not-allowed;
      }
      .pos-prod-sku { font-size: 11px; color: #64748b; font-weight: 600; }
      .pos-prod-name {
        font-size: 13.5px;
        font-weight: 700;
        color: #0f172a;
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .pos-prod-extra { font-size: 11.5px; color: #64748b; }
      .pos-prod-bottom {
        margin-top: auto;
        padding-top: 6px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
      }
      .pos-prod-price { font-size: 14px; font-weight: 800; color: #1d4ed8; }
      .pos-cart-badge {
        position: absolute;
        top: 8px;
        right: 8px;
        background: #1d4ed8;
        color: #fff;
        font-size: 11px;
        font-weight: 800;
        min-width: 22px;
        height: 22px;
        border-radius: 999px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0 6px;
      }

      /* Cart */
      .pos-cart-list {
        max-height: 265px;
        overflow-y: auto;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        margin-bottom: 12px;
        background: #f8fafc;
      }
      .pos-cart-item {
        background: #fff;
        padding: 10px 12px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .pos-cart-item:last-child { border-bottom: none; }
      .pos-cart-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 8px;
      }
      .pos-cart-controls {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .pos-qty-box {
        display: inline-flex;
        align-items: center;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        overflow: hidden;
        background: #fff;
      }
      .pos-qty-btn {
        width: 28px;
        height: 28px;
        border: none;
        background: #f1f5f9;
        font-weight: 800;
        cursor: pointer;
        font-size: 15px;
      }
      .pos-qty-btn:hover { background: #e2e8f0; }
      .pos-qty-input {
        width: 44px !important;
        padding: 3px !important;
        text-align: center;
        border: none !important;
        border-radius: 0 !important;
        font-weight: 700;
        font-size: 13px !important;
      }
      .pos-price-edit {
        width: 102px !important;
        padding: 4px 7px !important;
        font-size: 12.5px !important;
        text-align: right;
      }

      .pos-summary-box {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 12px;
        margin-bottom: 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .pos-summary-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 13.5px;
      }
      .pos-summary-total {
        border-top: 1px dashed #cbd5e1;
        padding-top: 8px;
        font-size: 17px;
        font-weight: 800;
        color: #1d4ed8;
      }
      .pos-pay-tabs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        margin-bottom: 12px;
      }
      .pos-pay-tab {
        padding: 9px 6px;
        border-radius: 9px;
        border: 2px solid #e2e8f0;
        background: #fff;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        text-align: center;
      }
      .pos-pay-tab.active {
        border-color: #1d4ed8;
        background: #eff6ff;
        color: #1d4ed8;
      }
      .pos-cash-chips {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 6px;
      }
      .pos-cash-chip {
        padding: 4px 9px;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #fff;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .pos-cash-chip:hover { background: #eff6ff; border-color: #93c5fd; }
      .pos-qr-box {
        border: 1px solid #bfdbfe;
        background: #f8fbff;
        border-radius: 12px;
        padding: 12px;
        text-align: center;
        margin-bottom: 12px;
      }
      .pos-qr-box img {
        max-width: 210px;
        width: 100%;
        border-radius: 10px;
        border: 1px solid #e2e8f0;
        background: #fff;
        margin: 8px auto;
        display: block;
      }
      .pos-checkout-btn {
        width: 100%;
        padding: 13px 16px;
        font-size: 15.5px;
        font-weight: 800;
        border-radius: 11px;
        border: none;
        background: linear-gradient(135deg, #16a34a 0%, #15803d 100%);
        color: #fff;
        cursor: pointer;
        box-shadow: 0 6px 16px rgba(21, 128, 61, 0.28);
      }
      .pos-checkout-btn:hover { filter: brightness(1.04); }
      .pos-checkout-btn:disabled {
        background: #94a3b8;
        box-shadow: none;
        cursor: not-allowed;
      }
    `;
    document.head.appendChild(style);
  }

  function injectUI() {
    if (document.getElementById('view-pos')) return;

    // 1. Add sidebar button right after Tổng quan
    const dashboardBtn = document.querySelector('.sidebar .nav-btn[data-view="dashboard"]');
    if (dashboardBtn) {
      const posBtn = document.createElement('button');
      posBtn.className = 'nav-btn';
      posBtn.dataset.view = 'pos';
      posBtn.innerHTML = '🛒 Bán hàng POS';
      dashboardBtn.insertAdjacentElement('afterend', posBtn);
    }

    // 2. Add POS main view section
    const mainContent = document.querySelector('main.content');
    if (mainContent) {
      const sec = document.createElement('section');
      sec.id = 'view-pos';
      sec.className = 'view-section';
      sec.innerHTML = `
        <div class="pos-layout">
          <!-- LEFT: PRODUCT CATALOG -->
          <div class="pos-panel">
            <div class="pos-search-bar">
              <input type="text" id="posSearchInput" placeholder="🔍 Tìm tên hàng hoặc quét mã vạch (nhấn Enter thêm nhanh)..." />
              <button type="button" class="btn btn-primary btn-sm" id="btnPosScanCamera">📷 Quét mã</button>
            </div>

            <div class="pos-filter-row">
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" data-posfilter="inStock">Còn hàng</button>
                <button type="button" class="btn btn-outline btn-sm" data-posfilter="all">Tất cả kho</button>
              </div>
              <span id="posCatalogCount" style="font-size:12.5px; color:#64748b; font-weight:600;">0 sản phẩm</span>
            </div>

            <div class="pos-product-grid" id="posProductGrid"></div>
          </div>

          <!-- RIGHT: CART & CHECKOUT -->
          <div class="pos-panel">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <strong style="font-size:15.5px;">🧾 Giỏ hàng thanh toán (<span id="posCartCount">0</span>)</strong>
              <button type="button" class="btn btn-outline btn-sm" id="btnPosClearCart">🗑️ Xóa giỏ</button>
            </div>

            <div class="pos-cart-list" id="posCartList"></div>

            <!-- Customer Info -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
              <input type="text" id="posCustomerName" placeholder="Tên khách hàng (tùy chọn)" style="padding:8px 10px; font-size:13px;" />
              <input type="text" id="posCustomerPhone" placeholder="SĐT khách (tùy chọn)" style="padding:8px 10px; font-size:13px;" />
            </div>

            <!-- Totals & Discount -->
            <div class="pos-summary-box">
              <div class="pos-summary-row">
                <span>Tạm tính:</span>
                <strong id="posSubtotalText">0 ₫</strong>
              </div>
              <div class="pos-summary-row" style="gap:8px;">
                <span>Chiết khấu:</span>
                <div style="display:flex; gap:4px; align-items:center;">
                  <input type="number" id="posDiscountInput" min="0" value="0" style="width:95px; padding:5px 8px; font-size:13px; text-align:right;" />
                  <select id="posDiscountType" style="width:64px; padding:5px; font-size:12.5px;">
                    <option value="vnd">VNĐ</option>
                    <option value="percent">%</option>
                  </select>
                </div>
              </div>
              <div class="pos-summary-row" id="posDiscountAmtRow" style="display:none; color:#b45309; font-size:12.5px;">
                <span>Đã giảm:</span>
                <span id="posDiscountAmtText">-0 ₫</span>
              </div>
              <div class="pos-summary-row pos-summary-total">
                <span>KHÁCH CẦN TRẢ:</span>
                <span id="posFinalTotalText">0 ₫</span>
              </div>
            </div>

            <!-- Payment Methods -->
            <div class="pos-pay-tabs">
              <button type="button" class="pos-pay-tab active" data-pay="cash">💵 Tiền mặt</button>
              <button type="button" class="pos-pay-tab" data-pay="transfer">🏦 VietQR</button>
              <button type="button" class="pos-pay-tab" data-pay="debt">📝 Ghi nợ</button>
            </div>

            <!-- Panel: Cash -->
            <div id="posPayCashPanel" style="margin-bottom:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <label for="posCashReceived" style="font-size:13px; font-weight:600; white-space:nowrap;">Khách đưa:</label>
                <input type="number" id="posCashReceived" min="0" step="1000" placeholder="Nhập tiền khách đưa..." style="padding:8px 10px; text-align:right; font-weight:700;" />
              </div>
              <div class="pos-cash-chips" id="posCashChips"></div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px; padding:8px 10px; background:#dcfce7; border-radius:8px; font-size:13.5px;">
                <span style="font-weight:600; color:#166534;" id="posChangeLabel">Tiền thừa trả khách:</span>
                <strong style="color:#15803d; font-size:15px;" id="posChangeValue">0 ₫</strong>
              </div>
            </div>

            <!-- Panel: VietQR Transfer -->
            <div id="posPayTransferPanel" style="display:none;">
              <div class="pos-qr-box" id="posQrBox"></div>
            </div>

            <!-- Panel: Debt -->
            <div id="posPayDebtPanel" style="display:none; margin-bottom:12px; background:#fef3c7; border:1px solid #f59e0b; border-radius:10px; padding:10px;">
              <div style="font-size:12.5px; color:#92400e; margin-bottom:8px;">
                <strong>📝 Lưu ý:</strong> Vui lòng nhập <strong>Tên khách hàng</strong> ở trên để dễ theo dõi công nợ.
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                <label for="posDebtPaid" style="font-size:13px; font-weight:600;">Trả trước (nếu có):</label>
                <input type="number" id="posDebtPaid" min="0" step="1000" value="0" style="width:130px; padding:6px 8px; text-align:right;" />
              </div>
              <div style="display:flex; justify-content:space-between; font-size:13.5px; font-weight:800; color:#b91c1c;">
                <span>Số tiền ghi nợ:</span>
                <span id="posDebtRemainText">0 ₫</span>
              </div>
            </div>

            <div class="form-group" style="margin-bottom:10px;">
              <input type="text" id="posOrderNote" placeholder="Ghi chú đơn hàng (VD: Giao tận nhà, hẹn thứ 6 trả)..." style="padding:8px 10px; font-size:13px;" />
            </div>

            <label style="display:flex; align-items:center; gap:8px; font-size:13px; font-weight:600; cursor:pointer; margin-bottom:12px;">
              <input type="checkbox" id="posAutoPrint" checked style="width:auto;" />
              <span>🖨️ Tự mở xem trước & In hóa đơn sau khi thanh toán</span>
            </label>

            <button type="button" class="pos-checkout-btn" id="btnPosCheckout" disabled>
              ✅ Thanh toán & Lưu hóa đơn
            </button>
          </div>
        </div>
      `;
      mainContent.appendChild(sec);
    }

    // 3. Bank VietQR Setup Modal
    const bankModal = document.createElement('div');
    bankModal.id = 'posBankModal';
    bankModal.className = 'modal-backdrop';
    bankModal.innerHTML = `
      <div class="modal" style="max-width:460px;">
        <div class="card-header" style="margin-bottom:10px;">
          <div class="card-title">🏦 Cài đặt tài khoản nhận VietQR</div>
          <button type="button" class="btn btn-outline btn-sm" id="btnCloseBankModal">Đóng</button>
        </div>
        <p style="font-size:13px; color:#64748b; margin-bottom:12px;">
          Chỉ cần nhập 1 lần. Mỗi khi thanh toán chuyển khoản, phần mềm tự tạo mã QR điền sẵn chính xác số tiền của đơn hàng.
        </p>
        <form id="posBankForm">
          <div class="form-group">
            <label for="bankSelectId">Ngân hàng nhận tiền *</label>
            <select id="bankSelectId" required>
              ${BANKS.map((b) => `<option value="${b.id}">${b.name} (${b.id})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="bankAccountNo">Số tài khoản *</label>
            <input type="text" id="bankAccountNo" placeholder="VD: 190368889999" required />
          </div>
          <div class="form-group">
            <label for="bankAccountName">Tên chủ tài khoản (không dấu)</label>
            <input type="text" id="bankAccountName" placeholder="VD: NGUYEN VAN A" style="text-transform:uppercase;" />
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
            <button type="button" class="btn btn-outline" id="btnCancelBankModal">Hủy</button>
            <button type="submit" class="btn btn-primary">💾 Lưu tài khoản VietQR</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(bankModal);
  }

  async function refreshPosProducts() {
    if (!window.NQDB) return;
    const [products, savedBank] = await Promise.all([
      window.NQDB.getAll('products'),
      window.NQDB.getSetting('bankConfig')
    ]);
    posState.products = products.sort((a, b) => b.id - a.id);
    if (savedBank && !posState.bankConfig) {
      posState.bankConfig = savedBank;
      localStorage.setItem(BANK_STORAGE_KEY, JSON.stringify(savedBank));
    }
    renderCatalog();
    renderCart();
  }

  function calcTotals() {
    const subtotal = posState.cart.reduce((s, item) => s + item.qty * item.unitPrice, 0);
    let discountAmt = 0;
    const dv = Math.max(0, Number(posState.discountValue) || 0);
    if (posState.discountType === 'percent') {
      discountAmt = Math.round((subtotal * Math.min(100, dv)) / 100);
    } else {
      discountAmt = Math.min(subtotal, Math.round(dv));
    }
    const finalTotal = Math.max(0, subtotal - discountAmt);
    const totalQty = posState.cart.reduce((s, item) => s + item.qty, 0);
    const totalCogs = posState.cart.reduce((s, item) => s + item.qty * (Number(item.costPrice) || 0), 0);
    return { subtotal, discountAmt, finalTotal, totalQty, totalCogs };
  }

  function addToCart(product) {
    if (!product) return;
    const stock = Number(product.stock) || 0;
    if (stock <= 0) {
      showToast(`"${product.name}" hiện đã hết hàng trong kho!`);
      return;
    }

    const existing = posState.cart.find((c) => c.productId === product.id);
    if (existing) {
      if (existing.qty + 1 > stock) {
        showToast(`Kho chỉ còn tối đa ${stock} ${product.unit} "${product.name}".`);
        return;
      }
      existing.qty += 1;
      existing.maxStock = stock;
    } else {
      posState.cart.push({
        productId: product.id,
        sku: product.sku || '',
        name: product.name,
        unit: product.unit || 'Cái',
        costPrice: Number(product.costPrice) || 0,
        unitPrice: Number(product.sellPrice) || 0,
        qty: 1,
        maxStock: stock
      });
    }
    renderCatalog();
    renderCart();
  }

  function renderCatalog() {
    const grid = document.getElementById('posProductGrid');
    if (!grid) return;

    const kw = (posState.search || '').trim().toLowerCase();
    const list = posState.products.filter((p) => {
      if (posState.stockFilter === 'inStock' && Number(p.stock) <= 0) return false;
      if (!kw) return true;
      return (
        (p.name || '').toLowerCase().includes(kw) ||
        (p.sku || '').toLowerCase().includes(kw) ||
        (p.extraField || '').toLowerCase().includes(kw)
      );
    });

    const countEl = document.getElementById('posCatalogCount');
    if (countEl) countEl.textContent = `${list.length} sản phẩm`;

    if (list.length === 0) {
      grid.innerHTML = `
        <div style="grid-column:1/-1; text-align:center; padding:32px 12px; color:#64748b;">
          Không tìm thấy sản phẩm phù hợp.<br/>
          <button type="button" class="btn btn-outline btn-sm" style="margin-top:10px;" onclick="window.NQApp.switchView('inventory')">📦 Sang Kho hàng thêm sản phẩm</button>
        </div>
      `;
      return;
    }

    grid.innerHTML = list
      .map((p) => {
        const cartItem = posState.cart.find((c) => c.productId === p.id);
        const out = Number(p.stock) <= 0;
        const stockBadge = out
          ? '<span class="badge badge-red" style="font-size:10.5px; padding:2px 6px;">Hết</span>'
          : `<span class="badge ${p.stock <= (p.minStock || 5) ? 'badge-orange' : 'badge-green'}" style="font-size:10.5px; padding:2px 6px;">Tồn: ${p.stock}</span>`;

        return `
          <div class="pos-prod-card ${cartItem ? 'in-cart' : ''} ${out ? 'out-of-stock' : ''}" onclick="window.NQPOS.addProductById(${p.id})">
            ${cartItem ? `<div class="pos-cart-badge">${cartItem.qty}</div>` : ''}
            <div class="pos-prod-sku">${esc(p.sku)}</div>
            <div class="pos-prod-name">${esc(p.name)}</div>
            ${p.extraField ? `<div class="pos-prod-extra">${esc(p.extraField)}</div>` : ''}
            <div class="pos-prod-bottom">
              <span class="pos-prod-price">${fmtVND(p.sellPrice)}</span>
              ${stockBadge}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderPaymentPanels(finalTotal) {
    const cashPanel = document.getElementById('posPayCashPanel');
    const transferPanel = document.getElementById('posPayTransferPanel');
    const debtPanel = document.getElementById('posPayDebtPanel');

    cashPanel.style.display = posState.paymentMethod === 'cash' ? 'block' : 'none';
    transferPanel.style.display = posState.paymentMethod === 'transfer' ? 'block' : 'none';
    debtPanel.style.display = posState.paymentMethod === 'debt' ? 'block' : 'none';

    if (posState.paymentMethod === 'cash') {
      const cashIn = Number(posState.cashReceived) || 0;
      const diff = cashIn - finalTotal;
      const labelEl = document.getElementById('posChangeLabel');
      const valEl = document.getElementById('posChangeValue');

      if (cashIn === 0 || diff >= 0) {
        labelEl.textContent = 'Tiền thừa trả khách:';
        valEl.textContent = fmtVND(Math.max(0, diff));
        valEl.style.color = '#15803d';
      } else {
        labelEl.textContent = 'Khách đưa còn thiếu:';
        valEl.textContent = fmtVND(Math.abs(diff));
        valEl.style.color = '#b91c1c';
      }

      // Quick cash chips
      const suggestions = [finalTotal];
      [50000, 100000, 200000, 500000].forEach((amt) => {
        if (amt > finalTotal) suggestions.push(amt);
      });
      const chipsEl = document.getElementById('posCashChips');
      chipsEl.innerHTML = suggestions
        .slice(0, 5)
        .map(
          (amt, idx) =>
            `<button type="button" class="pos-cash-chip" onclick="window.NQPOS.setCashReceived(${amt})">${
              idx === 0 ? 'Đủ tiền' : (amt / 1000).toLocaleString('vi-VN') + 'k'
            }</button>`
        )
        .join('');
    } else if (posState.paymentMethod === 'transfer') {
      const qrBox = document.getElementById('posQrBox');
      const bank = getBankConfig();
      if (!bank || !bank.bankId || !bank.accountNo) {
        qrBox.innerHTML = `
          <div style="font-size:13.5px; color:#334155; margin-bottom:10px;">
            Chưa cài đặt tài khoản ngân hàng nhận tiền <strong>VietQR</strong>.
          </div>
          <button type="button" class="btn btn-primary btn-sm" onclick="window.NQPOS.openBankModal()">⚙️ Cài đặt tài khoản VietQR ngay</button>
        `;
      } else {
        const bankObj = BANKS.find((b) => b.id === bank.bankId);
        const bankLabel = bankObj ? bankObj.name : bank.bankId;
        const addInfo = `TT NQ KHO ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h')}`;
        const qrUrl = buildVietQrUrl(bank, finalTotal, addInfo);

        qrBox.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <strong style="font-size:13px; color:#1e3a8a;">📱 Khách quét VietQR để chuyển khoản</strong>
            <button type="button" class="btn btn-outline btn-sm" style="padding:3px 8px; font-size:11px;" onclick="window.NQPOS.openBankModal()">Đổi TK</button>
          </div>
          ${
            finalTotal > 0 && navigator.onLine
              ? `<img src="${qrUrl}" alt="Mã VietQR thanh toán" />`
              : `<div style="padding:14px; font-size:12.5px; color:#64748b; background:#fff; border-radius:8px; margin:8px 0;">
                   ${finalTotal <= 0 ? 'Thêm sản phẩm vào giỏ để hiện mã QR tự điền số tiền.' : 'Đang Offline — Khách chuyển khoản thủ công theo thông tin bên dưới:'}
                 </div>`
          }
          <div style="font-size:12.5px; color:#334155; line-height:1.5;">
            <strong>${esc(bankLabel)}</strong> · STK: <strong>${esc(bank.accountNo)}</strong><br/>
            ${bank.accountName ? `Chủ TK: <strong>${esc(bank.accountName)}</strong> · ` : ''}Số tiền: <strong style="color:#1d4ed8;">${fmtVND(finalTotal)}</strong>
          </div>
        `;
      }
    } else if (posState.paymentMethod === 'debt') {
      const paid = Math.min(finalTotal, Math.max(0, Number(posState.debtPaid) || 0));
      const remain = Math.max(0, finalTotal - paid);
      document.getElementById('posDebtRemainText').textContent = fmtVND(remain);
    }
  }

  function renderCart() {
    const listEl = document.getElementById('posCartList');
    if (!listEl) return;

    const totals = calcTotals();
    document.getElementById('posCartCount').textContent = String(totals.totalQty);
    document.getElementById('posSubtotalText').textContent = fmtVND(totals.subtotal);

    const discRow = document.getElementById('posDiscountAmtRow');
    discRow.style.display = totals.discountAmt > 0 ? 'flex' : 'none';
    document.getElementById('posDiscountAmtText').textContent = '-' + fmtVND(totals.discountAmt);
    document.getElementById('posFinalTotalText').textContent = fmtVND(totals.finalTotal);

    const checkoutBtn = document.getElementById('btnPosCheckout');
    checkoutBtn.disabled = posState.cart.length === 0;
    checkoutBtn.textContent =
      posState.cart.length === 0
        ? '✅ Thanh toán & Lưu hóa đơn'
        : `✅ Thanh toán ${fmtVND(totals.finalTotal)}`;

    if (posState.cart.length === 0) {
      listEl.innerHTML =
        '<div style="text-align:center; padding:26px 12px; color:#64748b; font-size:13px;">Giỏ hàng đang trống.<br/>Bấm chọn sản phẩm bên trái hoặc quét mã vạch để thêm.</div>';
    } else {
      listEl.innerHTML = posState.cart
        .map(
          (item, idx) => `
          <div class="pos-cart-item">
            <div class="pos-cart-top">
              <div>
                <strong style="font-size:13.5px;">${esc(item.name)}</strong>
                <div style="font-size:11.5px; color:#64748b;">${esc(item.sku)} · ĐVT: ${esc(item.unit)} (Tồn: ${item.maxStock})</div>
              </div>
              <button type="button" class="btn btn-danger btn-sm" style="padding:2px 7px;" onclick="window.NQPOS.removeCartItem(${idx})">✕</button>
            </div>
            <div class="pos-cart-controls">
              <div class="pos-qty-box">
                <button type="button" class="pos-qty-btn" onclick="window.NQPOS.stepQty(${idx}, -1)">−</button>
                <input type="number" class="pos-qty-input" min="1" max="${item.maxStock}" value="${item.qty}" onchange="window.NQPOS.setQty(${idx}, this.value)" />
                <button type="button" class="pos-qty-btn" onclick="window.NQPOS.stepQty(${idx}, 1)">+</button>
              </div>
              <div style="display:flex; align-items:center; gap:6px;">
                <span style="font-size:11.5px; color:#64748b;">×</span>
                <input type="number" class="pos-price-edit" min="0" step="1000" value="${item.unitPrice}" onchange="window.NQPOS.setPrice(${idx}, this.value)" title="Bấm để sửa nhanh giá bán" />
              </div>
              <strong style="font-size:13.5px; color:#1d4ed8; min-width:80px; text-align:right;">${fmtVND(item.qty * item.unitPrice)}</strong>
            </div>
          </div>
        `
        )
        .join('');
    }

    renderPaymentPanels(totals.finalTotal);
  }

  async function submitCheckout() {
    if (posState.cart.length === 0) return;

    const totals = calcTotals();
    const customerName = document.getElementById('posCustomerName').value.trim();
    const customerPhone = document.getElementById('posCustomerPhone').value.trim();
    const note = document.getElementById('posOrderNote').value.trim();

    if (posState.paymentMethod === 'debt' && !customerName) {
      alert('Vui lòng nhập Tên khách hàng khi chọn hình thức Ghi nợ.');
      document.getElementById('posCustomerName').focus();
      return;
    }

    // Verify fresh stock before committing
    for (const item of posState.cart) {
      const dbProd = await window.NQDB.getById('products', item.productId);
      if (!dbProd || Number(dbProd.stock) < item.qty) {
        alert(`Sản phẩm "${item.name}" không đủ tồn kho (hiện còn ${dbProd ? dbProd.stock : 0}). Vui lòng điều chỉnh lại số lượng.`);
        await refreshPosProducts();
        return;
      }
    }

    const now = Date.now();
    // Deduct stock for every item
    for (const item of posState.cart) {
      const dbProd = await window.NQDB.getById('products', item.productId);
      dbProd.stock = Math.max(0, Number(dbProd.stock) - item.qty);
      dbProd.updatedAt = now;
      await window.NQDB.put('products', dbProd);
    }

    const payMethod = posState.paymentMethod;
    let paidAmount = totals.finalTotal;
    let cashReceived = totals.finalTotal;
    let changeAmount = 0;
    let debtAmount = 0;

    if (payMethod === 'cash') {
      const entered = Number(posState.cashReceived) || 0;
      cashReceived = entered > 0 ? entered : totals.finalTotal;
      changeAmount = Math.max(0, cashReceived - totals.finalTotal);
    } else if (payMethod === 'debt') {
      paidAmount = Math.min(totals.finalTotal, Math.max(0, Number(posState.debtPaid) || 0));
      debtAmount = Math.max(0, totals.finalTotal - paidAmount);
    }

    const itemsPayload = posState.cart.map((item) => ({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      qty: item.qty,
      unitPrice: item.unitPrice,
      costPrice: item.costPrice,
      lineTotal: item.qty * item.unitPrice
    }));

    const summaryName =
      itemsPayload.length === 1
        ? itemsPayload[0].name
        : `Đơn POS (${itemsPayload.length} món): ${itemsPayload
            .slice(0, 2)
            .map((i) => i.name)
            .join(', ')}${itemsPayload.length > 2 ? '...' : ''}`;

    const payLabel =
      payMethod === 'cash'
        ? 'Tiền mặt'
        : payMethod === 'transfer'
          ? 'Chuyển khoản VietQR'
          : `Ghi nợ (Còn nợ ${fmtVND(debtAmount)})`;

    const autoNoteParts = [payLabel];
    if (customerName) autoNoteParts.push(`KH: ${customerName}`);
    if (note) autoNoteParts.push(note);

    const newOrder = {
      type: 'out',
      isPosOrder: true,
      items: itemsPayload,
      productId: itemsPayload[0].productId,
      productName: summaryName,
      qty: totals.totalQty,
      unitPrice: totals.totalQty > 0 ? Math.round(totals.finalTotal / totals.totalQty) : 0,
      costPriceAtSale: totals.totalQty > 0 ? totals.totalCogs / totals.totalQty : 0,
      totalCogs: totals.totalCogs,
      subtotal: totals.subtotal,
      discountType: posState.discountType,
      discountValue: Number(posState.discountValue) || 0,
      discountAmount: totals.discountAmt,
      totalAmount: totals.finalTotal,
      paymentMethod: payMethod,
      paidAmount,
      cashReceived,
      changeAmount,
      debtAmount,
      customerName,
      customerPhone,
      note: autoNoteParts.join(' · '),
      dateStr: todayStr(),
      timestamp: now
    };

    const newId = await window.NQDB.add('transactions', newOrder);
    newOrder.id = newId;
    posState.dirty = true;

    // Reset cart
    posState.cart = [];
    posState.discountValue = 0;
    posState.cashReceived = 0;
    posState.debtPaid = 0;
    document.getElementById('posDiscountInput').value = '0';
    document.getElementById('posCashReceived').value = '';
    document.getElementById('posDebtPaid').value = '0';
    document.getElementById('posCustomerName').value = '';
    document.getElementById('posCustomerPhone').value = '';
    document.getElementById('posOrderNote').value = '';

    await refreshPosProducts();
    showToast(`✅ Đã lưu đơn hàng #HD${String(newId).padStart(5, '0')} (${fmtVND(totals.finalTotal)})`);

    if (document.getElementById('posAutoPrint').checked && window.NQTools) {
      const [shopName, shopPhone, shopAddress] = await Promise.all([
        window.NQDB.getSetting('shopName'),
        window.NQDB.getSetting('shopPhone'),
        window.NQDB.getSetting('shopAddress')
      ]);
      window.NQTools.openPrintModal(newOrder, {
        shopName: shopName || 'NQ Quản Lí Kho',
        shopPhone: shopPhone || '',
        shopAddress: shopAddress || ''
      });
    }
  }

  function handleBarcodeInPos(rawCode) {
    const code = String(rawCode || '').trim().toLowerCase();
    if (!code) return false;
    const match = posState.products.find((p) => (p.sku || '').trim().toLowerCase() === code);
    if (match) {
      addToCart(match);
      showToast(`Đã thêm "${match.name}" vào giỏ!`);
      return true;
    }
    return false;
  }

  function openBankModal() {
    const cfg = getBankConfig();
    if (cfg) {
      document.getElementById('bankSelectId').value = cfg.bankId || 'VCB';
      document.getElementById('bankAccountNo').value = cfg.accountNo || '';
      document.getElementById('bankAccountName').value = cfg.accountName || '';
    }
    document.getElementById('posBankModal').classList.add('open');
  }

  function closeBankModal() {
    document.getElementById('posBankModal').classList.remove('open');
  }

  window.NQPOS = {
    addProductById(id) {
      const p = posState.products.find((item) => item.id === id);
      if (p) addToCart(p);
    },
    stepQty(idx, delta) {
      const item = posState.cart[idx];
      if (!item) return;
      const next = item.qty + delta;
      if (next <= 0) {
        posState.cart.splice(idx, 1);
      } else if (next > item.maxStock) {
        showToast(`Kho chỉ còn tối đa ${item.maxStock} ${item.unit}.`);
        return;
      } else {
        item.qty = next;
      }
      renderCatalog();
      renderCart();
    },
    setQty(idx, val) {
      const item = posState.cart[idx];
      if (!item) return;
      let q = Math.floor(Number(val) || 1);
      if (q <= 0) q = 1;
      if (q > item.maxStock) {
        q = item.maxStock;
        showToast(`Đã giới hạn theo tồn kho tối đa (${item.maxStock}).`);
      }
      item.qty = q;
      renderCatalog();
      renderCart();
    },
    setPrice(idx, val) {
      const item = posState.cart[idx];
      if (!item) return;
      item.unitPrice = Math.max(0, Number(val) || 0);
      renderCart();
    },
    removeCartItem(idx) {
      posState.cart.splice(idx, 1);
      renderCatalog();
      renderCart();
    },
    setCashReceived(amount) {
      posState.cashReceived = amount;
      document.getElementById('posCashReceived').value = String(amount);
      renderPaymentPanels(calcTotals().finalTotal);
    },
    openBankModal,
    closeBankModal,
    getBankConfig,
    buildVietQrUrl,
    getBankName(id) {
      const found = BANKS.find((b) => b.id === id);
      return found ? found.name : id;
    }
  };

  function bindEvents() {
    // Open POS when clicking new sidebar button
    const posNavBtn = document.querySelector('.sidebar .nav-btn[data-view="pos"]');
    if (posNavBtn) {
      posNavBtn.addEventListener('click', () => {
        if (window.NQApp) window.NQApp.switchView('pos');
        refreshPosProducts();
      });
    }

    // Sync data cleanly when leaving POS after making sales
    document.querySelectorAll('.sidebar .nav-btn').forEach((btn) => {
      if (btn.dataset.view === 'pos') return;
      btn.addEventListener('click', () => {
        if (posState.dirty) {
          sessionStorage.setItem('nq_reopen_view', btn.dataset.view);
          window.location.reload();
        }
      });
    });

    // Rebind "+ Bán hàng nhanh" top button to open POS directly
    const quickBtn = document.getElementById('btnQuickSale');
    if (quickBtn) {
      const freshBtn = quickBtn.cloneNode(true);
      quickBtn.parentNode.replaceChild(freshBtn, quickBtn);
      freshBtn.addEventListener('click', () => {
        if (window.NQApp) window.NQApp.switchView('pos');
        refreshPosProducts();
      });
    }

    // Override deleteTransaction to restore stock for multi-item POS orders
    if (window.NQApp && typeof window.NQApp.deleteTransaction === 'function') {
      const origDeleteTx = window.NQApp.deleteTransaction.bind(window.NQApp);
      window.NQApp.deleteTransaction = async function (id) {
        const tx = await window.NQDB.getById('transactions', id);
        if (tx && Array.isArray(tx.items) && tx.items.length > 0) {
          if (!confirm(`Xóa đơn POS (${tx.items.length} món) sẽ tự động hoàn lại toàn bộ số lượng vào kho. Tiếp tục?`)) {
            return;
          }
          for (const item of tx.items) {
            const prod = await window.NQDB.getById('products', item.productId);
            if (prod) {
              prod.stock = Number(prod.stock) + Number(item.qty);
              await window.NQDB.put('products', prod);
            }
          }
          await window.NQDB.remove('transactions', id);
          showToast('Đã xóa đơn POS và hoàn kho toàn bộ sản phẩm.');
          setTimeout(() => window.location.reload(), 500);
          return;
        }
        return origDeleteTx(id);
      };
    }

    // Search & USB barcode Enter
    const searchInput = document.getElementById('posSearchInput');
    searchInput.addEventListener('input', (e) => {
      posState.search = e.target.value;
      renderCatalog();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const val = searchInput.value.trim();
        if (!val) return;
        if (handleBarcodeInPos(val)) {
          searchInput.value = '';
          posState.search = '';
          renderCatalog();
          return;
        }
        // If exactly 1 filtered product matches, add it immediately
        const kw = val.toLowerCase();
        const matches = posState.products.filter(
          (p) =>
            Number(p.stock) > 0 &&
            ((p.name || '').toLowerCase().includes(kw) || (p.sku || '').toLowerCase().includes(kw))
        );
        if (matches.length === 1) {
          addToCart(matches[0]);
          searchInput.value = '';
          posState.search = '';
          renderCatalog();
        }
      }
    });

    // Camera scan in POS
    document.getElementById('btnPosScanCamera').addEventListener('click', () => {
      if (!window.NQTools) return;
      window.NQTools.openScanner((code) => {
        if (!handleBarcodeInPos(code)) {
          showToast(`Không tìm thấy mã "${code}" trong kho.`);
        }
      });
    });

    // Filter buttons
    document.querySelectorAll('[data-posfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        posState.stockFilter = btn.dataset.posfilter;
        document.querySelectorAll('[data-posfilter]').forEach((b) => {
          b.className = b.dataset.posfilter === posState.stockFilter ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm';
        });
        renderCatalog();
      });
    });

    // Clear cart
    document.getElementById('btnPosClearCart').addEventListener('click', () => {
      if (posState.cart.length === 0) return;
      if (!confirm('Xóa toàn bộ sản phẩm đang có trong giỏ hàng?')) return;
      posState.cart = [];
      renderCatalog();
      renderCart();
    });

    // Discount inputs
    document.getElementById('posDiscountInput').addEventListener('input', (e) => {
      posState.discountValue = Number(e.target.value) || 0;
      renderCart();
    });
    document.getElementById('posDiscountType').addEventListener('change', (e) => {
      posState.discountType = e.target.value;
      renderCart();
    });

    // Payment method tabs
    document.querySelectorAll('.pos-pay-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        posState.paymentMethod = btn.dataset.pay;
        document.querySelectorAll('.pos-pay-tab').forEach((b) => {
          b.classList.toggle('active', b.dataset.pay === posState.paymentMethod);
        });
        renderPaymentPanels(calcTotals().finalTotal);
      });
    });

    document.getElementById('posCashReceived').addEventListener('input', (e) => {
      posState.cashReceived = Number(e.target.value) || 0;
      renderPaymentPanels(calcTotals().finalTotal);
    });

    document.getElementById('posDebtPaid').addEventListener('input', (e) => {
      posState.debtPaid = Number(e.target.value) || 0;
      renderPaymentPanels(calcTotals().finalTotal);
    });

    document.getElementById('btnPosCheckout').addEventListener('click', submitCheckout);

    // Bank modal
    document.getElementById('btnCloseBankModal').addEventListener('click', closeBankModal);
    document.getElementById('btnCancelBankModal').addEventListener('click', closeBankModal);
    document.getElementById('posBankForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const cfg = {
        bankId: document.getElementById('bankSelectId').value,
        accountNo: document.getElementById('bankAccountNo').value.trim(),
        accountName: document.getElementById('bankAccountName').value.trim().toUpperCase()
      };
      await saveBankConfig(cfg);
      closeBankModal();
      renderPaymentPanels(calcTotals().finalTotal);
      showToast('Đã lưu tài khoản nhận VietQR thành công!');
    });

    // Reopen target view after sync reload
    const pendingView = sessionStorage.getItem('nq_reopen_view');
    if (pendingView) {
      sessionStorage.removeItem('nq_reopen_view');
      setTimeout(() => {
        if (window.NQApp) window.NQApp.switchView(pendingView);
      }, 120);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    injectStyles();
    injectUI();
    bindEvents();
    setTimeout(refreshPosProducts, 180);
  });
})();
