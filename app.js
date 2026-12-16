(function () {
  const INDUSTRIES = {
    grocery: {
      id: 'grocery',
      name: 'Tạp hóa / Siêu thị mini / Hiệu thuốc',
      desc: 'Tự bật quản lý Hạn sử dụng, Số lô và đơn vị quy đổi.',
      extraLabel: 'Hạn sử dụng / Số lô',
      extraPlaceholder: 'VD: HSD 12/2027 - Lô A1',
      showExtra: true
    },
    fashion: {
      id: 'fashion',
      name: 'Thời trang / Mỹ phẩm / Phụ kiện - Trang sức',
      desc: 'Tự bật quản lý Size, Màu sắc, Chất liệu và mẫu mã.',
      extraLabel: 'Phân loại (Size / Màu / Chất liệu)',
      extraPlaceholder: 'VD: Size M - Màu đen',
      showExtra: true
    },
    electronics: {
      id: 'electronics',
      name: 'Điện máy / Linh kiện / Phụ tùng',
      desc: 'Tự bật theo dõi mã Serial, IMEI và thời hạn bảo hành.',
      extraLabel: 'Serial / IMEI & Bảo hành',
      extraPlaceholder: 'VD: BH 12 tháng - Chính hãng',
      showExtra: true
    },
    wholesale: {
      id: 'wholesale',
      name: 'Kho sỉ / Đại lý phân phối',
      desc: 'Tự bật ghi chú quy cách thùng và chính sách giá sỉ.',
      extraLabel: 'Quy cách thùng / Giá sỉ',
      extraPlaceholder: 'VD: Thùng 24 hộp - Sỉ từ 5 thùng',
      showExtra: true
    },
    general: {
      id: 'general',
      name: 'Hộ kinh doanh cơ bản (Siêu tối giản)',
      desc: 'Ẩn các mục phụ không cần thiết, chỉ tập trung Nhập - Xuất - Lãi ngày.',
      extraLabel: 'Ghi chú sản phẩm',
      extraPlaceholder: 'Không bắt buộc',
      showExtra: false
    }
  };

  let state = {
    shopName: 'NQ Quản Lí Kho',
    shopPhone: '',
    shopAddress: '',
    industry: null,
    products: [],
    transactions: [],
    txMode: 'out',
    selectedIndustryDraft: 'grocery',
    deferredInstallPrompt: null
  };

  function getLocalDateStr(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatVND(num) {
    const n = Number(num) || 0;
    return n.toLocaleString('vi-VN') + ' ₫';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function getIndustryConfig() {
    return INDUSTRIES[state.industry] || INDUSTRIES.general;
  }

  function getShopInfo() {
    return {
      shopName: state.shopName,
      shopPhone: state.shopPhone,
      shopAddress: state.shopAddress
    };
  }

  async function loadAllData() {
    const [shopName, shopPhone, shopAddress, industry, products, transactions] = await Promise.all([
      window.NQDB.getSetting('shopName'),
      window.NQDB.getSetting('shopPhone'),
      window.NQDB.getSetting('shopAddress'),
      window.NQDB.getSetting('industry'),
      window.NQDB.getAll('products'),
      window.NQDB.getAll('transactions')
    ]);

    state.shopName = shopName || 'NQ Quản Lí Kho';
    state.shopPhone = shopPhone || '';
    state.shopAddress = shopAddress || '';
    state.industry = industry;
    state.products = products.sort((a, b) => b.id - a.id);
    state.transactions = transactions.sort((a, b) => b.timestamp - a.timestamp);
  }

  function updateHeader() {
    document.getElementById('headerShopName').textContent = state.shopName;
    const cfg = getIndustryConfig();
    document.getElementById('headerIndustryBadge').textContent = state.industry
      ? cfg.name
      : 'Chưa chọn ngành';

    const thExtra = document.getElementById('thExtraField');
    thExtra.textContent = cfg.extraLabel;
    thExtra.style.display = cfg.showExtra ? '' : 'none';
  }

  function updateNetworkBadge() {
    const badge = document.getElementById('networkStatusBadge');
    if (navigator.onLine) {
      badge.className = 'badge badge-green';
      badge.textContent = '● Trực tuyến';
    } else {
      badge.className = 'badge badge-orange';
      badge.textContent = '● Chế độ Offline (An toàn)';
    }
  }

  function switchView(viewName) {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === 'view-' + viewName);
    });
    renderAll();
  }

  function computeDayStats(dateStr) {
    const dayTx = state.transactions.filter((t) => t.dateStr === dateStr);
    let revenue = 0;
    let cogs = 0;
    let expense = 0;
    let importCost = 0;
    let outCount = 0;

    dayTx.forEach((t) => {
      if (t.type === 'out') {
        revenue += t.totalAmount;
        cogs += (t.costPriceAtSale || 0) * (t.qty || 0);
        outCount += 1;
      } else if (t.type === 'expense') {
        expense += t.totalAmount;
      } else if (t.type === 'in') {
        importCost += t.totalAmount;
      }
    });

    const netProfit = revenue - cogs - expense;
    return { revenue, cogs, expense, importCost, netProfit, outCount, dayTx };
  }

  function renderDashboard() {
    const today = getLocalDateStr();
    const todayStats = computeDayStats(today);

    const inventoryValue = state.products.reduce(
      (sum, p) => sum + (Number(p.stock) || 0) * (Number(p.costPrice) || 0),
      0
    );

    const outOfStock = state.products.filter((p) => Number(p.stock) <= 0);
    const lowStock = state.products.filter(
      (p) => Number(p.stock) > 0 && Number(p.stock) <= Number(p.minStock || 5)
    );

    document.getElementById('kpiTodayRevenue').textContent = formatVND(todayStats.revenue);
    document.getElementById('kpiTodayOrders').textContent = `${todayStats.outCount} phiếu xuất bán`;

    const profitEl = document.getElementById('kpiTodayProfit');
    profitEl.textContent = formatVND(todayStats.netProfit);
    profitEl.className = 'kpi-value ' + (todayStats.netProfit >= 0 ? 'text-green' : 'text-red');

    document.getElementById('kpiInventoryValue').textContent = formatVND(inventoryValue);
    document.getElementById('kpiProductCount').textContent = `${state.products.length} mã hàng đang quản lý`;
    document.getElementById('kpiAlertCount').textContent = String(outOfStock.length + lowStock.length);

    const insights = [];
    if (state.products.length === 0) {
      insights.push({
        cls: 'warn',
        text: 'Kho hàng của bạn đang trống. Hãy vào mục "Kho hàng" để thêm sản phẩm đầu tiên hoặc bấm "Nạp dữ liệu mẫu" để trải nghiệm ngay.'
      });
    } else {
      if (outOfStock.length > 0) {
        const names = outOfStock.slice(0, 3).map((p) => p.name).join(', ');
        insights.push({
          cls: 'danger',
          text: `Cảnh báo hết hàng: Có ${outOfStock.length} mặt hàng đã về 0 (${names}${outOfStock.length > 3 ? '...' : ''}). Nên tạo phiếu nhập kho sớm để tránh mất khách.`
        });
      }
      if (lowStock.length > 0) {
        const names = lowStock.slice(0, 3).map((p) => `${p.name} (còn ${p.stock})`).join(', ');
        insights.push({
          cls: 'warn',
          text: `Sắp chạm mức tồn tối thiểu: ${names}. Hãy cân nhắc đặt thêm hàng từ nhà cung cấp.`
        });
      }

      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const soldIds = new Set(
        state.transactions
          .filter((t) => t.type === 'out' && t.timestamp >= sevenDaysAgo)
          .map((t) => t.productId)
      );
      const slowProducts = state.products.filter(
        (p) => Number(p.stock) > 0 && !soldIds.has(p.id)
      );
      if (slowProducts.length > 0 && state.transactions.length > 0) {
        const lockedCapital = slowProducts.reduce((s, p) => s + p.stock * p.costPrice, 0);
        insights.push({
          cls: 'warn',
          text: `Phát hiện hàng bán chậm: ${slowProducts.length} mặt hàng chưa phát sinh đơn trong 7 ngày qua, đang đọng khoảng ${formatVND(lockedCapital)} tiền vốn.`
        });
      }

      if (todayStats.outCount > 0) {
        const margin = todayStats.revenue > 0
          ? Math.round((todayStats.netProfit / todayStats.revenue) * 100)
          : 0;
        insights.push({
          cls: 'good',
          text: `Tình hình hôm nay: Doanh thu đạt ${formatVND(todayStats.revenue)}, biên lợi nhuận thực đạt ${margin}% (${formatVND(todayStats.netProfit)}).`
        });
      } else {
        insights.push({
          cls: '',
          text: 'Hôm nay chưa có phiếu xuất bán nào. Bấm nút "+ Bán hàng nhanh" ở góc trên để ghi nhận đơn đầu tiên.'
        });
      }
    }

    document.getElementById('smartInsightList').innerHTML = insights
      .map((i) => `<li class="insight-item ${i.cls}">${escapeHtml(i.text)}</li>`)
      .join('');

    const recentBody = document.getElementById('recentTxBody');
    if (todayStats.dayTx.length === 0) {
      recentBody.innerHTML = '<tr><td colspan="6" class="empty-state">Chưa có giao dịch nào trong hôm nay.</td></tr>';
    } else {
      recentBody.innerHTML = todayStats.dayTx.slice(0, 8).map((t) => {
        const timeStr = new Date(t.timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        const badge = t.type === 'out'
          ? '<span class="badge badge-green">Xuất bán</span>'
          : t.type === 'in'
            ? '<span class="badge badge-blue">Nhập kho</span>'
            : '<span class="badge badge-orange">Chi phí</span>';
        const label = t.type === 'expense' ? (t.note || 'Chi phí vận hành') : t.productName;
        const printBtn = t.type === 'expense'
          ? '-'
          : `<button class="btn btn-outline btn-sm" onclick="window.NQApp.printTransaction(${t.id})">🖨️ In</button>`;
        return `
          <tr>
            <td>${timeStr}</td>
            <td>${badge}</td>
            <td><strong>${escapeHtml(label)}</strong></td>
            <td>${t.type === 'expense' ? '-' : t.qty}</td>
            <td><strong>${formatVND(t.totalAmount)}</strong></td>
            <td>${printBtn}</td>
          </tr>
        `;
      }).join('');
    }
  }

  function renderInventory() {
    const cfg = getIndustryConfig();
    const keyword = (document.getElementById('searchProductInput').value || '').trim().toLowerCase();
    const filtered = state.products.filter((p) => {
      if (!keyword) return true;
      return (
        (p.name || '').toLowerCase().includes(keyword) ||
        (p.sku || '').toLowerCase().includes(keyword) ||
        (p.extraField || '').toLowerCase().includes(keyword)
      );
    });

    const tbody = document.getElementById('inventoryTableBody');
    const colCount = cfg.showExtra ? 7 : 6;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty-state">Không có sản phẩm nào. Bấm "+ Thêm sản phẩm mới" để bắt đầu.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map((p) => {
      let statusBadge = '<span class="badge badge-green">Ổn định</span>';
      if (p.stock <= 0) statusBadge = '<span class="badge badge-red">Hết hàng</span>';
      else if (p.stock <= (p.minStock || 5)) statusBadge = '<span class="badge badge-orange">Sắp hết</span>';

      return `
        <tr>
          <td>
            <strong>${escapeHtml(p.name)}</strong><br/>
            <span style="font-size:12px; color:var(--muted);">Mã: ${escapeHtml(p.sku)} · ĐVT: ${escapeHtml(p.unit)}</span>
          </td>
          ${cfg.showExtra ? `<td>${escapeHtml(p.extraField || '-')}</td>` : ''}
          <td>${formatVND(p.costPrice)}</td>
          <td><strong>${formatVND(p.sellPrice)}</strong></td>
          <td><strong>${p.stock}</strong> ${escapeHtml(p.unit)}</td>
          <td>${statusBadge}</td>
          <td>
            <div style="display:flex; gap:6px;">
              <button class="btn btn-outline btn-sm" onclick="window.NQApp.editProduct(${p.id})">Sửa</button>
              <button class="btn btn-danger btn-sm" onclick="window.NQApp.deleteProduct(${p.id})">Xóa</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderTransactionSelect() {
    const select = document.getElementById('txProductSelect');
    const currentVal = select.value;
    if (state.products.length === 0) {
      select.innerHTML = '<option value="">-- Chưa có sản phẩm nào trong kho --</option>';
    } else {
      select.innerHTML = state.products
        .map((p) => `<option value="${p.id}">[${escapeHtml(p.sku)}] ${escapeHtml(p.name)} (Tồn: ${p.stock} ${escapeHtml(p.unit)})</option>`)
        .join('');
      if (currentVal && state.products.some((p) => String(p.id) === currentVal)) {
        select.value = currentVal;
      }
    }
    syncTxPriceFromProduct();
  }

  function syncTxPriceFromProduct() {
    if (state.txMode === 'expense') {
      updateTxPreview();
      return;
    }
    const prodId = Number(document.getElementById('txProductSelect').value);
    const prod = state.products.find((p) => p.id === prodId);
    if (prod) {
      document.getElementById('txUnitPrice').value =
        state.txMode === 'out' ? prod.sellPrice : prod.costPrice;
    }
    updateTxPreview();
  }

  function updateTxPreview() {
    let total = 0;
    if (state.txMode === 'expense') {
      total = Number(document.getElementById('txExpenseAmount').value) || 0;
    } else {
      const qty = Number(document.getElementById('txQty').value) || 0;
      const price = Number(document.getElementById('txUnitPrice').value) || 0;
      total = qty * price;
    }
    document.getElementById('txTotalPreview').value = formatVND(total);
  }

  function setTxMode(mode) {
    state.txMode = mode;
    document.querySelectorAll('.mode-tab').forEach((btn) => {
      btn.className = 'mode-tab';
      if (btn.dataset.txmode === mode) {
        btn.classList.add('active-' + mode);
      }
    });

    const prodFields = document.getElementById('txProductFields');
    const scanBar = document.getElementById('txBarcodeBar');
    const expFields = document.getElementById('txExpenseFields');
    const priceLabel = document.getElementById('txPriceLabel');
    const submitBtn = document.getElementById('btnSubmitTx');
    const autoPrintWrap = document.getElementById('autoPrintWrap');

    if (mode === 'expense') {
      prodFields.style.display = 'none';
      if (scanBar) scanBar.style.display = 'none';
      if (autoPrintWrap) autoPrintWrap.style.display = 'none';
      expFields.style.display = 'grid';
      submitBtn.textContent = 'Lưu khoản chi phí';
    } else {
      prodFields.style.display = 'grid';
      if (scanBar) scanBar.style.display = 'flex';
      if (autoPrintWrap) autoPrintWrap.style.display = 'flex';
      expFields.style.display = 'none';
      priceLabel.textContent = mode === 'out' ? 'Đơn giá bán (VNĐ)' : 'Đơn giá nhập (VNĐ)';
      submitBtn.textContent = mode === 'out' ? 'Lưu phiếu xuất bán' : 'Lưu phiếu nhập kho';
      syncTxPriceFromProduct();
    }
    updateTxPreview();
  }

  function applyScannedBarcodeToTx(rawCode) {
    const code = String(rawCode || '').trim();
    if (!code) return;
    const found = state.products.find(
      (p) => (p.sku || '').trim().toLowerCase() === code.toLowerCase()
    );

    if (found) {
      if (state.txMode === 'expense') setTxMode('out');
      const select = document.getElementById('txProductSelect');
      const isSame = Number(select.value) === found.id;
      select.value = String(found.id);
      if (isSame) {
        const qtyInput = document.getElementById('txQty');
        qtyInput.value = String((Number(qtyInput.value) || 0) + 1);
      } else {
        document.getElementById('txQty').value = '1';
      }
      syncTxPriceFromProduct();
      showToast(`Đã nhận mã "${found.sku}" → ${found.name}`);
    } else {
      if (confirm(`Không tìm thấy sản phẩm có mã "${code}" trong kho. Bạn có muốn thêm sản phẩm mới với mã này ngay không?`)) {
        switchView('inventory');
        openProductModal(null, code);
      }
    }
  }

  function renderTransactionHistory() {
    const tbody = document.getElementById('txHistoryBody');
    if (state.transactions.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Chưa có lịch sử phiếu nào.</td></tr>';
      return;
    }

    tbody.innerHTML = state.transactions.slice(0, 60).map((t) => {
      const dt = new Date(t.timestamp).toLocaleString('vi-VN', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
      const badge = t.type === 'out'
        ? '<span class="badge badge-green">Xuất bán</span>'
        : t.type === 'in'
          ? '<span class="badge badge-blue">Nhập kho</span>'
          : '<span class="badge badge-orange">Chi phí</span>';
      const detail = t.type === 'expense'
        ? 'Chi phí vận hành'
        : `${escapeHtml(t.productName)} (${formatVND(t.unitPrice)})`;

      const printBtn = t.type === 'expense'
        ? ''
        : `<button class="btn btn-outline btn-sm" onclick="window.NQApp.printTransaction(${t.id})">🖨️ In</button>`;

      return `
        <tr>
          <td style="white-space:nowrap;">${dt}</td>
          <td>${badge}</td>
          <td>${detail}</td>
          <td>${t.type === 'expense' ? '-' : t.qty}</td>
          <td><strong>${formatVND(t.totalAmount)}</strong></td>
          <td>${escapeHtml(t.note || '-')}</td>
          <td>
            <div style="display:flex; gap:6px;">
              ${printBtn}
              <button class="btn btn-danger btn-sm" onclick="window.NQApp.deleteTransaction(${t.id})">Xóa</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderReport() {
    const dateInput = document.getElementById('reportDateInput');
    if (!dateInput.value) dateInput.value = getLocalDateStr();
    const stats = computeDayStats(dateInput.value);

    document.getElementById('repRevenue').textContent = formatVND(stats.revenue);
    document.getElementById('repCogs').textContent = formatVND(stats.cogs);
    document.getElementById('repExpense').textContent = formatVND(stats.expense);

    const netEl = document.getElementById('repNetProfit');
    netEl.textContent = formatVND(stats.netProfit);
    netEl.className = 'kpi-value ' + (stats.netProfit >= 0 ? 'text-green' : 'text-red');

    document.getElementById('repImportCost').textContent = formatVND(stats.importCost);

    const summaryEl = document.getElementById('repSummarySentence');
    if (stats.outCount === 0 && stats.expense === 0 && stats.importCost === 0) {
      summaryEl.className = 'insight-item';
      summaryEl.textContent = `Ngày ${dateInput.value} chưa phát sinh giao dịch nào.`;
    } else {
      summaryEl.className = stats.netProfit >= 0 ? 'insight-item good' : 'insight-item danger';
      summaryEl.textContent = `Tổng kết ngày ${dateInput.value}: Phát sinh ${stats.outCount} đơn xuất bán với doanh thu ${formatVND(stats.revenue)}. Sau khi trừ ${formatVND(stats.cogs)} tiền vốn hàng và ${formatVND(stats.expense)} chi phí khác, thực lãi cầm tay là ${formatVND(stats.netProfit)}.`;
    }
  }

  function renderAll() {
    updateHeader();
    renderDashboard();
    renderInventory();
    renderTransactionSelect();
    renderTransactionHistory();
    renderReport();
  }

  function openSetupModal() {
    document.getElementById('setupShopName').value = state.shopName || 'NQ Quản Lí Kho';
    document.getElementById('setupShopPhone').value = state.shopPhone || '';
    document.getElementById('setupShopAddress').value = state.shopAddress || '';
    state.selectedIndustryDraft = state.industry || 'grocery';
    renderIndustryOptions();
    document.getElementById('setupModal').classList.add('open');
  }

  function renderIndustryOptions() {
    const container = document.getElementById('industryOptions');
    container.innerHTML = Object.values(INDUSTRIES).map((ind) => `
      <div class="industry-option ${state.selectedIndustryDraft === ind.id ? 'selected' : ''}" data-ind="${ind.id}">
        <strong>${escapeHtml(ind.name)}</strong>
        <span>${escapeHtml(ind.desc)}</span>
      </div>
    `).join('');

    container.querySelectorAll('.industry-option').forEach((el) => {
      el.addEventListener('click', () => {
        state.selectedIndustryDraft = el.dataset.ind;
        renderIndustryOptions();
      });
    });
  }

  function openProductModal(product = null, prefillSku = '') {
    const cfg = getIndustryConfig();
    const extraGroup = document.getElementById('prodExtraGroup');
    extraGroup.style.display = cfg.showExtra ? 'flex' : 'none';
    document.getElementById('prodExtraLabel').textContent = cfg.extraLabel;
    document.getElementById('prodExtra').placeholder = cfg.extraPlaceholder;

    if (product) {
      document.getElementById('productModalTitle').textContent = 'Chỉnh sửa sản phẩm';
      document.getElementById('prodId').value = product.id;
      document.getElementById('prodSku').value = product.sku;
      document.getElementById('prodName').value = product.name;
      document.getElementById('prodUnit').value = product.unit;
      document.getElementById('prodExtra').value = product.extraField || '';
      document.getElementById('prodCost').value = product.costPrice;
      document.getElementById('prodPrice').value = product.sellPrice;
      document.getElementById('prodStock').value = product.stock;
      document.getElementById('prodMinStock').value = product.minStock ?? 5;
    } else {
      document.getElementById('productModalTitle').textContent = 'Thêm sản phẩm mới';
      document.getElementById('productForm').reset();
      document.getElementById('prodId').value = '';
      document.getElementById('prodSku').value =
        prefillSku || 'SP' + String(state.products.length + 1).padStart(3, '0');
      document.getElementById('prodUnit').value = 'Cái';
      document.getElementById('prodMinStock').value = '5';
    }
    document.getElementById('productModal').classList.add('open');
  }

  function closeProductModal() {
    document.getElementById('productModal').classList.remove('open');
  }

  async function loadSampleData() {
    if (state.products.length > 0 && !confirm('Kho đã có sản phẩm. Bạn vẫn muốn thêm 3 sản phẩm mẫu để dùng thử?')) {
      return;
    }
    const now = Date.now();
    const samples = [
      { sku: '8934563138165', name: 'Sản phẩm mẫu A (Bán chạy)', unit: 'Cái', extraField: 'Lô mới nhất', costPrice: 120000, sellPrice: 195000, stock: 25, minStock: 5, createdAt: now },
      { sku: 'NQ002', name: 'Sản phẩm mẫu B (Sắp hết)', unit: 'Hộp', extraField: 'Chuẩn thương mại', costPrice: 80000, sellPrice: 135000, stock: 3, minStock: 5, createdAt: now },
      { sku: 'NQ003', name: 'Sản phẩm mẫu C (Cao cấp)', unit: 'Chiếc', extraField: 'Bảo hành 12 tháng', costPrice: 350000, sellPrice: 520000, stock: 12, minStock: 4, createdAt: now }
    ];
    for (const item of samples) {
      await window.NQDB.add('products', item);
    }
    await loadAllData();
    renderAll();
    showToast('Đã nạp 3 sản phẩm mẫu vào kho!');
  }

  window.NQApp = {
    switchView,
    closeProductModal,
    editProduct(id) {
      const prod = state.products.find((p) => p.id === id);
      if (prod) openProductModal(prod);
    },
    printTransaction(id) {
      const tx = state.transactions.find((t) => t.id === id);
      if (tx && window.NQTools) {
        window.NQTools.openPrintModal(tx, getShopInfo());
      }
    },
    async deleteProduct(id) {
      if (!confirm('Bạn có chắc muốn xóa sản phẩm này khỏi kho?')) return;
      await window.NQDB.remove('products', id);
      await loadAllData();
      renderAll();
      showToast('Đã xóa sản phẩm.');
    },
    async deleteTransaction(id) {
      const tx = state.transactions.find((t) => t.id === id);
      if (!tx) return;
      if (!confirm('Xóa phiếu này sẽ tự động hoàn lại số lượng tồn kho tương ứng. Tiếp tục?')) return;

      if (tx.type === 'out' || tx.type === 'in') {
        const prod = await window.NQDB.getById('products', tx.productId);
        if (prod) {
          prod.stock = tx.type === 'out'
            ? Number(prod.stock) + Number(tx.qty)
            : Math.max(0, Number(prod.stock) - Number(tx.qty));
          await window.NQDB.put('products', prod);
        }
      }
      await window.NQDB.remove('transactions', id);
      await loadAllData();
      renderAll();
      showToast('Đã xóa phiếu và đồng bộ lại tồn kho.');
    }
  };

  async function initApp() {
    await window.NQDB.init();
    if (window.NQLicense) {
      await window.NQLicense.init();
    }
    await loadAllData();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      document.getElementById('btnInstallApp').style.display = 'inline-flex';
    });

    document.getElementById('btnInstallApp').addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      document.getElementById('btnInstallApp').style.display = 'none';
    });

    window.addEventListener('online', updateNetworkBadge);
    window.addEventListener('offline', updateNetworkBadge);
    updateNetworkBadge();

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('btnQuickSale').addEventListener('click', () => {
      switchView('transactions');
      setTxMode('out');
    });

    // Nút Quét mã vạch bằng camera
    const btnScanProd = document.getElementById('btnScanProdSku');
    if (btnScanProd) {
      btnScanProd.addEventListener('click', () => {
        window.NQTools.openScanner((code) => {
          document.getElementById('prodSku').value = code;
          showToast('Đã điền mã vạch: ' + code);
        });
      });
    }

    const btnScanTx = document.getElementById('btnScanTxBarcode');
    if (btnScanTx) {
      btnScanTx.addEventListener('click', () => {
        window.NQTools.openScanner((code) => applyScannedBarcodeToTx(code));
      });
    }

    // Hỗ trợ máy quét mã vạch cầm tay USB/Bluetooth
    const usbInput = document.getElementById('txUsbBarcodeInput');
    if (usbInput) {
      usbInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const code = usbInput.value.trim();
          usbInput.value = '';
          if (code) applyScannedBarcodeToTx(code);
        }
      });
    }

    document.getElementById('btnSaveSetup').addEventListener('click', async () => {
      const shopName = document.getElementById('setupShopName').value.trim() || 'NQ Quản Lí Kho';
      const shopPhone = document.getElementById('setupShopPhone').value.trim();
      const shopAddress = document.getElementById('setupShopAddress').value.trim();
      await Promise.all([
        window.NQDB.setSetting('shopName', shopName),
        window.NQDB.setSetting('shopPhone', shopPhone),
        window.NQDB.setSetting('shopAddress', shopAddress),
        window.NQDB.setSetting('industry', state.selectedIndustryDraft)
      ]);
      document.getElementById('setupModal').classList.remove('open');
      await loadAllData();
      renderAll();
      showToast('Đã lưu thông tin cửa hàng của bạn!');
    });

    document.getElementById('btnOpenIndustrySetup').addEventListener('click', openSetupModal);

    document.getElementById('btnAddProduct').addEventListener('click', () => openProductModal(null));
    document.getElementById('btnLoadSample').addEventListener('click', loadSampleData);
    document.getElementById('searchProductInput').addEventListener('input', renderInventory);

    document.getElementById('productForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const idVal = document.getElementById('prodId').value;
      const data = {
        sku: document.getElementById('prodSku').value.trim(),
        name: document.getElementById('prodName').value.trim(),
        unit: document.getElementById('prodUnit').value.trim() || 'Cái',
        extraField: document.getElementById('prodExtra').value.trim(),
        costPrice: Number(document.getElementById('prodCost').value) || 0,
        sellPrice: Number(document.getElementById('prodPrice').value) || 0,
        stock: Number(document.getElementById('prodStock').value) || 0,
        minStock: Number(document.getElementById('prodMinStock').value) || 5,
        updatedAt: Date.now()
      };

      if (idVal) {
        data.id = Number(idVal);
        await window.NQDB.put('products', data);
        showToast('Đã cập nhật sản phẩm.');
      } else {
        data.createdAt = Date.now();
        await window.NQDB.add('products', data);
        showToast('Đã thêm sản phẩm mới vào kho.');
      }
      closeProductModal();
      await loadAllData();
      renderAll();
    });

    document.querySelectorAll('.mode-tab').forEach((btn) => {
      btn.addEventListener('click', () => setTxMode(btn.dataset.txmode));
    });
    document.getElementById('txProductSelect').addEventListener('change', syncTxPriceFromProduct);
    document.getElementById('txQty').addEventListener('input', updateTxPreview);
    document.getElementById('txUnitPrice').addEventListener('input', updateTxPreview);
    document.getElementById('txExpenseAmount').addEventListener('input', updateTxPreview);

    document.getElementById('txForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const note = document.getElementById('txNote').value.trim();
      const todayStr = getLocalDateStr();
      const now = Date.now();

      if (state.txMode === 'expense') {
        const amount = Number(document.getElementById('txExpenseAmount').value) || 0;
        if (amount <= 0) {
          alert('Vui lòng nhập số tiền chi lớn hơn 0.');
          return;
        }
        await window.NQDB.add('transactions', {
          type: 'expense',
          totalAmount: amount,
          note: note || 'Chi phí phát sinh',
          dateStr: todayStr,
          timestamp: now
        });
        document.getElementById('txExpenseAmount').value = '';
        document.getElementById('txNote').value = '';
        await loadAllData();
        renderAll();
        showToast('Đã ghi nhận khoản chi phí.');
        return;
      }

      const prodId = Number(document.getElementById('txProductSelect').value);
      const prod = state.products.find((p) => p.id === prodId);
      if (!prod) {
        alert('Vui lòng thêm ít nhất 1 sản phẩm vào kho trước khi tạo phiếu.');
        return;
      }

      const qty = Number(document.getElementById('txQty').value) || 0;
      const unitPrice = Number(document.getElementById('txUnitPrice').value) || 0;
      if (qty <= 0) {
        alert('Số lượng phải lớn hơn 0.');
        return;
      }

      if (state.txMode === 'out' && qty > prod.stock) {
        alert(`Tồn kho "${prod.name}" hiện chỉ còn ${prod.stock} ${prod.unit}, không đủ để xuất ${qty}.`);
        return;
      }

      if (state.txMode === 'out') {
        prod.stock = Number(prod.stock) - qty;
      } else {
        prod.stock = Number(prod.stock) + qty;
        if (unitPrice > 0) prod.costPrice = unitPrice;
      }
      prod.updatedAt = now;
      await window.NQDB.put('products', prod);

      const newTx = {
        type: state.txMode,
        productId: prod.id,
        productName: prod.name,
        qty,
        unitPrice,
        costPriceAtSale: prod.costPrice,
        totalAmount: qty * unitPrice,
        note,
        dateStr: todayStr,
        timestamp: now
      };
      const newId = await window.NQDB.add('transactions', newTx);
      newTx.id = newId;

      document.getElementById('txQty').value = '1';
      document.getElementById('txNote').value = '';
      await loadAllData();
      renderAll();
      showToast(state.txMode === 'out' ? 'Đã lưu phiếu xuất bán & trừ kho!' : 'Đã nhập kho thành công!');

      const autoPrint = document.getElementById('chkAutoPrintReceipt');
      if (autoPrint && autoPrint.checked && window.NQTools) {
        window.NQTools.openPrintModal(newTx, getShopInfo());
      }
    });

    document.getElementById('reportDateInput').value = getLocalDateStr();
    document.getElementById('reportDateInput').addEventListener('change', renderReport);

    document.getElementById('btnExportBackup').addEventListener('click', async () => {
      const jsonText = await window.NQDB.exportBackup();
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `NQ-QuanLiKho-Backup-${getLocalDateStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã tải tệp sao lưu về máy!');
    });

    document.getElementById('btnImportBackupTrigger').addEventListener('click', () => {
      document.getElementById('importBackupFile').click();
    });

    document.getElementById('importBackupFile').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        await window.NQDB.importBackup(text);
        await loadAllData();
        renderAll();
        showToast('Khôi phục dữ liệu thành công!');
      } catch (err) {
        alert('Không thể khôi phục tệp này: ' + err.message);
      }
      e.target.value = '';
    });

    renderAll();

    const licStatus = window.NQLicense ? window.NQLicense.getStatus() : null;
    if (!state.industry && !(licStatus && licStatus.locked)) {
      openSetupModal();
    }
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();
