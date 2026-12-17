// appcontroller.js - Alpine.js App Controller
// Semua aksi tambah / ubah / hapus berjalan lewat modal:
//  - modal form  : produk, restok, penjualan (error validasi tampil di dalam modal)
//  - modal konfirmasi: pengganti confirm() bawaan browser untuk hapus / batalkan

document.addEventListener('alpine:init', () => {
    // =====================================================================
    // PENGGANTI KONTROL BAWAAN BROWSER
    //  x-pick      : <select>            -> tombol + modal pilihan
    //  x-datepick  : <input type=date|month> -> tombol + modal kalender
    // Elemen aslinya tetap ada (disembunyikan) sehingga x-model dan @change tetap bekerja.
    // =====================================================================
    if (typeof Alpine.directive === 'function') {
        const modelAttr = el => [...el.attributes].find(a => a.name === 'x-model' || a.name.startsWith('x-model.'));
        const appOf = el => Alpine.$data(el.closest('[x-data]') || el);
        const chevron = '<svg class="h-4 w-4 shrink-0 rotate-90 text-slate-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5"/></svg>';
        const calIcon = '<svg class="h-4 w-4 shrink-0 text-slate-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5"/></svg>';

        // Bangun tombol pengganti; return { btn, setLabel, mirror }
        const makeTrigger = (el, icon) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = el.className + ' pick-btn';
            const label = document.createElement('span');
            label.className = 'truncate';
            btn.appendChild(label);
            btn.insertAdjacentHTML('beforeend', icon);
            if (el.id) { btn.id = el.id; el.removeAttribute('id'); }
            el.style.display = 'none';
            el.tabIndex = -1;
            el.parentNode.insertBefore(btn, el.nextSibling);
            const mirror = () => {
                ['aria-label', 'data-autofocus', 'disabled'].forEach(a => {
                    if (el.hasAttribute(a)) btn.setAttribute(a, el.getAttribute(a)); else btn.removeAttribute(a);
                });
            };
            mirror();
            const mo = new MutationObserver(mirror);
            mo.observe(el, { attributes: true, attributeFilter: ['aria-label', 'data-autofocus', 'disabled'] });
            const title = () => {
                const l = btn.id ? document.querySelector(`label[for="${btn.id}"]`) : null;
                return (l && l.textContent.trim().replace(/\s*\(opsional\)\s*$/i, '')) || el.getAttribute('aria-label') || 'Pilih';
            };
            const setLabel = (text, placeholder) => {
                label.textContent = text;
                label.classList.toggle('text-slate-400', !!placeholder);
            };
            return { btn, setLabel, title, stop: () => { mo.disconnect(); btn.remove(); el.style.display = ''; } };
        };

        Alpine.directive('pick', (el, _d, { effect, evaluateLater, cleanup }) => {
            if (el.tagName !== 'SELECT') return;
            const t = makeTrigger(el, chevron);
            const attr = modelAttr(el);
            let model;
            const update = () => {
                const val = attr ? String(model === undefined || model === null ? '' : model) : el.value;
                const opts = [...el.options];
                const cur = opts.find(o => o.value === val) || (attr ? null : opts[0]);
                const placeholder = !cur || cur.value === '';
                t.setLabel(cur ? cur.textContent.trim() : (opts[0] ? opts[0].textContent.trim() : ''), placeholder);
            };
            if (attr) { const get = evaluateLater(attr.value); effect(() => get(v => { model = v; update(); })); }
            const mo = new MutationObserver(update);
            mo.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['value', 'disabled'] });
            t.btn.addEventListener('click', () => {
                const val = attr ? String(model === undefined || model === null ? '' : model) : el.value;
                appOf(el).openSelectPicker({
                    title: t.title(),
                    value: val,
                    options: [...el.options].map(o => ({ value: o.value, label: o.textContent.trim(), disabled: o.disabled })),
                    apply: v => {
                        el.value = v;
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    },
                    trigger: t.btn
                });
            });
            update();
            cleanup(() => { mo.disconnect(); t.stop(); });
        });

        Alpine.directive('datepick', (el, _d, { effect, evaluateLater, cleanup }) => {
            if (el.tagName !== 'INPUT' || (el.type !== 'date' && el.type !== 'month')) return;
            const kind = el.type;
            const t = makeTrigger(el, calIcon);
            const attr = modelAttr(el);
            let model;
            const update = () => {
                const v = String(attr ? (model === undefined || model === null ? '' : model) : el.value);
                t.setLabel(v ? Team.fmtPick(v, kind) : (kind === 'month' ? 'Pilih bulan' : 'Pilih tanggal'), !v);
            };
            if (attr) { const get = evaluateLater(attr.value); effect(() => get(v => { model = v; update(); })); }
            t.btn.addEventListener('click', () => {
                appOf(el).openDatePicker({
                    kind, title: t.title(), value: String(attr ? (model === undefined || model === null ? '' : model) : el.value),
                    min: el.min || '', max: el.max || '', clearable: el.hasAttribute('data-clearable'),
                    apply: v => {
                        el.value = v;
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    },
                    trigger: t.btn
                });
            });
            update();
            cleanup(() => t.stop());
        });
    }

    const blankPicker = () => ({ show: false, kind: 'select', title: '', options: [], value: '', search: '', apply: null, y: 0, m: 0, min: '', max: '', clearable: false });
    // Nilai awal form (fungsi, supaya selalu objek baru)
    const blankProduct = () => ({ name: '', category: 'Pakaian', base_price: '', sell_price: '', stock: '' });
    // Form restok: produk dipilih dari katalog; titipan opsional
    const blankPurchase = () => ({ catalog_id: '', consigned: false, consignor: '', qty: '', unit: 'pcs', packing_cost: '', shipping_cost: '', note: '' });
    // Form katalog: harga beli / jual / poin NASA, masing-masing per Pcs atau per Box
    const blankCatalog = () => ({ name: '', buy_price: '', buy_unit: 'pcs', sell_price: '', sell_unit: 'pcs', nasa_points: '', nasa_unit: 'pcs', pcs_per_box: '' });
    // Form transaksi (4 slide): 1 Pemesan, 2 Produk, 3 Keuangan, 4 Pengiriman & status
    const blankSale = () => ({
        channel: 'Shopee',
        status: 'Pending', // dipakai hanya untuk online; offline otomatis Selesai
        customer_name: '', customer_phone: '', customer_address: '',
        items: [{ product_id: '', qty: 1, sell_price: '' }],
        free_product: '',
        other_cost: '', other_cost_note: '', pac_commission: '',
        middleman_mode: 'nominal', middleman_value: '',   // Perantara (ongkir): nominal Rp atau persen dari omset
        packing_fee: 2000, platform_admin_fee: '',
        payment_method: '',
        stock_mode: 'deduct',               // 'deduct' = potong stok (tidak pernah minus), 'none' = jangan ubah stok
        nasa_points: '', nasa_manual: false, // Total Poin NASA: otomatis dari katalog, atau input manual
        testimonial: false, social: '', tracking_no: '', processed_by: ''
    });
    const SALE_DRAFT_KEY = 'olshop_sale_draft';
    const SALE_STEPS = [
        { n: 1, label: 'Pemesan',  icon: 'user' },
        { n: 2, label: 'Produk',   icon: 'box' },
        { n: 3, label: 'Keuangan', icon: 'wallet' },
        { n: 4, label: 'Status',   icon: 'truck' }
    ];
    const PAYMENT_METHODS = ['Tunai', 'Transfer Bank', 'QRIS', 'E-Wallet (GoPay/OVO/DANA)', 'COD (Bayar di Tempat)', 'Saldo Marketplace'];
    const blankConfirm = () => ({ show: false, title: '', message: '', confirmText: 'Ya', cancelText: 'Batal', danger: true, action: null });

    // Urutan alur pesanan online
    const STATUS_FLOW = ['Pending', 'Dibayar', 'Dikirim', 'Selesai'];
    // Pesanan "aktif" = online yang belum selesai / batal. Sisanya masuk Riwayat.
    const ACTIVE_STATUSES = ['Pending', 'Dibayar', 'Dikirim'];
    const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

    Alpine.data('olshopApp', () => ({
        activeTab: 'dashboard',

        products: [],
        purchases: [],
        sales: [],

        newProduct: blankProduct(),
        newPurchase: blankPurchase(),
        catalog: [],            // Master Produk (katalog)
        newCatalog: blankCatalog(),
        editingCatalogId: null,
        showCatalogModal: false,
        picker: blankPicker(),   // modal pilihan / kalender
        // ---- Tim Intann ----
        team: [], teamSales: [],
        teamSection: 'stats',          // stats | sales | members
        teamMode: 'month', teamMonth: Team.thisMonth(), teamFrom: '', teamTo: '', teamCat: 'all',
        teamTarget: 40,
        teamReport: { target: 40, range: { label: '' }, rows: [], products: [], totals: { points: 0, qty: 0, count: 0, members: 0, closed: 0, active: 0 }, trend: { labels: [], values: [], titles: [] } },
        teamMemberFilter: 'all', teamSearch: '',
        showMemberModal: false, editingMemberId: null, newMember: { name: '', category: 'downline' },
        showTeamSaleModal: false, editingTeamSaleId: null,
        newTeamSale: { date: '', member_id: '', items: [{ catalog_id: '', qty: 1 }], points: '', points_manual: false, note: '' },
        catalogSearch: '',
        newSale: blankSale(),
        saleDraftRestored: false,

        editingProductId: null, // null = mode tambah
        editingPurchaseId: null,
        editingSaleId: null,    // null = mode tambah

        // Status tampil/sembunyi tiap modal
        showProductModal: false,
        showPurchaseModal: false,
        showSaleModal: false,
        confirmDlg: blankConfirm(),
        modalError: '',         // pesan error di dalam modal form yang sedang terbuka

        saleFilter: 'all',      // filter pesanan aktif (tab Penjualan)

        // ---- Form transaksi multi-step ----
        saleSteps: SALE_STEPS,
        paymentMethods: PAYMENT_METHODS,
        saleStep: 1,
        customers: [],          // riwayat pemesan (auto-complete)
        processors: [],         // riwayat nama petugas
        showCustSuggest: false,

        // ---- Dashboard ----
        videoSrc: 'video.mp4',          // ganti dengan video milikmu (mp4/webm, tanpa suara)
        videoPoster: 'assets/dashboard-poster.jpg', // gambar saat video belum siap
        videoFailed: false,                         // true kalau file video tidak ditemukan
        soundOn: false,                             // suara video (mulai senyap: aturan autoplay browser)
        userPaused: false,                          // true kalau pengguna memilih "kurangi gerakan"
        dashMonth: Report.empty(),                  // laporan bulan ini (vs bulan lalu)
        dashWeek: Report.empty(),                   // laporan 7 hari terakhir (untuk grafik)

        // ---- Riwayat & laporan ----
        period: 'month',        // periode laporan (menyaring semua yang ada di tab Riwayat)
        customFrom: '',
        customTo: '',
        periods: Report.PERIODS,
        report: Report.empty(), // hasil hitungan periode ini (diisi recompute())
        chartTable: false,      // tampilan tabel sebagai pengganti grafik
        histStatus: 'all',      // all | Selesai | Batal
        histChannel: 'all',
        histSearch: '',
        histSort: 'new',        // new | old | high | low
        histLimit: 20,          // jumlah baris yang ditampilkan (tombol "Tampilkan lagi")
        histBase: [],           // riwayat dalam periode (belum disaring status/channel/cari)
        histList: [],           // riwayat setelah semua filter & urutan
        showDetailModal: false,
        showDataModal: false,   // modal Data & backup
        lastBackup: Backup.lastBackup(), // waktu backup terakhir (ISO) atau null
        detailId: null,

        // Daftar tab (dipakai navigasi atas di desktop & bottom bar di HP)
        tabs: [
            { key: 'dashboard', label: 'Dashboard', icon: 'chart' },
            { key: 'products',  label: 'Produk',    icon: 'box' },
            { key: 'team',      label: 'Tim Intann', icon: 'users' },
            { key: 'sales',     label: 'Penjualan', icon: 'cash' },
            { key: 'history',   label: 'Riwayat',   icon: 'receipt' }
        ],

        // Label, warna badge, dan teks tombol "lanjut" untuk tiap status.
        // `action` = teks tombol yang memindahkan pesanan DARI status ini ke langkah berikutnya.
        // `short` = label singkat untuk indikator progres di kartu.
        statusInfo: {
            Pending:  { icon: 'clock', label: 'Menunggu Bayar',   short: 'Menunggu', badge: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',       action: 'Tandai Sudah Dibayar' },
            Dibayar:  { icon: 'card', label: 'Sudah Dibayar',    short: 'Dibayar',  badge: 'bg-blush-100 text-brand-700 ring-1 ring-blush-300',      action: 'Tandai Dikirim' },
            Dikirim:  { icon: 'truck', label: 'Dalam Pengiriman', short: 'Dikirim',  badge: 'bg-brand-100 text-brand-800 ring-1 ring-brand-200',      action: 'Selesaikan Transaksi' },
            Selesai:  { icon: 'check-circle', label: 'Selesai',          short: 'Selesai',  badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200', action: '' },
            Batal:    { icon: 'x-circle', label: 'Batal',            short: 'Batal',    badge: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',      action: '' }
        },
        statusFlow: STATUS_FLOW,

        // Tab filter pesanan aktif: Semua + tiga tahap yang belum selesai
        get filterOptions() {
            return [
                { key: 'all', label: 'Semua' },
                ...ACTIVE_STATUSES.map(k => ({ key: k, label: this.statusInfo[k].label }))
            ];
        },
        // Tab filter di Riwayat
        get histStatusOptions() {
            return [
                { key: 'all', label: 'Semua' },
                { key: 'Selesai', label: 'Selesai' },
                { key: 'Batal', label: 'Batal' }
            ];
        },

        // Ikon SVG (lihat icons.js): dipakai di template lewat x-html="icon('nama', 'kelas')"
        icon(name, cls) { return Icons.svg(name, cls); },

        // Notifikasi non-blocking untuk aksi di luar modal (mis. ganti status, hapus)
        toast: { show: false, msg: '', type: 'ok' },
        notify(msg, type = 'ok') {
            this.toast = { show: true, msg, type };
            clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => { this.toast.show = false; }, type === 'error' ? 5000 : 2500);
        },

        init() {
            // Ingat tab terakhir agar refresh tidak kembali ke Dashboard
            try {
                const t = localStorage.getItem('olshop_tab');
                if (this.tabs.some(x => x.key === t)) this.activeTab = t;
            } catch (e) {}
            this.$watch('activeTab', t => {
                try { localStorage.setItem('olshop_tab', t); } catch (e) {}
                window.scrollTo(0, 0);
            });
            // Filter riwayat & periode: hitung ulang laporan dan daftar
            ['period', 'customFrom', 'customTo', 'histStatus', 'histChannel', 'histSearch', 'histSort'].forEach(k =>
                this.$watch(k, () => { this.histLimit = 20; this.recompute(); }));
            // Grafik digambar saat tab Riwayat dibuka / tampilan grafik-tabel diganti
            this.$watch('activeTab', t => { this.renderCharts(60); this.syncVideo(); });
            // Hormati pengaturan "kurangi gerakan": video tidak diputar otomatis
            try {
                if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    this.userPaused = true;
                    this.$nextTick(() => this.syncVideo());
                }
            } catch (e) {}
            this.$watch('chartTable', () => this.renderCharts(0));
            // Tim Intann: filter -> hitung ulang statistik & gambar ulang grafik
            try { const tg = Number(localStorage.getItem('olshop_team_target')); if (tg > 0) this.teamTarget = tg; } catch (e) {}
            ['teamMode', 'teamMonth', 'teamFrom', 'teamTo', 'teamCat', 'teamTarget'].forEach(k => this.$watch(k, () => {
                if (k === 'teamTarget') { try { if (Number(this.teamTarget) > 0) localStorage.setItem('olshop_team_target', String(this.teamTarget)); } catch (e) {} }
                this.recomputeTeam();
            }));
            this.$watch('teamSection', () => this.renderTeamCharts(60));
            this.$watch('activeTab', () => this.renderTeamCharts(60));
            this.refreshData();
        },

        refreshData() {
            this.catalog = DB.getCatalog();
            this.customers = DB.getCustomers();
            this.processors = DB.getProcessors();
            this.products = DB.getProducts();
            this.purchases = DB.getPurchases();
            this.sales = DB.getSales();
            this.team = DB.getTeam();
            this.teamSales = DB.getTeamSales();
            this.recomputeTeam();
            this.recompute();
        },

        // =====================================================================
        // INFRASTRUKTUR MODAL (fokus, keyboard, error)
        // =====================================================================
        get anyModalOpen() {
            return this.picker.show || this.showProductModal || this.showMemberModal || this.showTeamSaleModal || this.showPurchaseModal || this.showSaleModal || this.showDetailModal || this.showDataModal || this.showCatalogModal || this.confirmDlg.show;
        },
        // Simpan elemen yang sedang fokus, lalu kembalikan saat modal ditutup
        rememberFocus() { this._lastFocus = document.activeElement; },
        restoreFocus() {
            const el = this._lastFocus; this._lastFocus = null;
            if (el && typeof el.focus === 'function') setTimeout(() => el.focus(), 0);
        },
        // Fokus ke elemen [data-autofocus] pertama di dalam modal (menunggu animasi mulai)
        focusFirst(rootId) {
            setTimeout(() => {
                const root = document.getElementById(rootId);
                const target = root && root.querySelector('[data-autofocus]');
                if (target) target.focus();
            }, 80);
        },
        // Jaga agar Tab tidak keluar dari modal (focus trap)
        trapTab(e) {
            const root = e.currentTarget;
            const f = [...root.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
                .filter(el => el.offsetParent !== null);
            if (!f.length) return;
            const first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        },
        // Esc menutup modal paling atas
        closeTopModal() {
            if (this.picker.show) this.closePicker();
            else if (this.confirmDlg.show) this.confirmNo();
            else if (this.showSaleModal) this.closeSaleModal();
            else if (this.showTeamSaleModal) this.closeTeamSaleModal();
            else if (this.showMemberModal) this.closeMemberModal();
            else if (this.showCatalogModal) this.closeCatalogModal();
            else if (this.showPurchaseModal) this.closePurchaseModal();
            else if (this.showProductModal) this.closeProductModal();
            else if (this.showDetailModal) this.closeDetail();
            else if (this.showDataModal) this.closeDataModal();
        },
        // Tampilkan error di dalam modal dan gulir ke atas supaya terlihat
        setModalError(msg) {
            this.modalError = msg;
            this.$nextTick(() => {
                document.querySelectorAll('.modal-body').forEach(el => el.scrollTo({ top: 0, behavior: 'smooth' }));
            });
        },

        // ---------- Modal konfirmasi (pengganti confirm()) ----------
        ask(opts) {
            this.rememberFocus();
            this.confirmDlg = { ...blankConfirm(), ...opts, show: true };
            this.focusFirst('dlg-confirm');
        },
        confirmYes() {
            const act = this.confirmDlg.action;
            this.confirmDlg.show = false;
            this.restoreFocus();
            if (typeof act === 'function') act();
        },
        confirmNo() {
            this.confirmDlg.show = false;
            this.restoreFocus();
        },

        // =====================================================================
        // DASHBOARD
        // =====================================================================
        get totalAssetValue() {
            return this.products.reduce((sum, p) => sum + (p.base_price * p.stock), 0);
        },
        // Apakah tanggal ISO jatuh di bulan & tahun berjalan?
        isThisMonth(iso) {
            const d = new Date(iso), now = new Date();
            return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
        },
        // Pesanan Selesai yang uangnya masuk bulan ini (data lama tanpa completed_at memakai tanggal transaksi)
        get monthSales() {
            return this.sales.filter(s => s.status === 'Selesai' && this.isThisMonth(s.completed_at || s.date));
        },
        get totalMonthRevenue() {
            return this.monthSales.reduce((sum, s) => sum + s.summary.gross_revenue, 0);
        },
        get totalMonthProfit() {
            return this.monthSales.reduce((sum, s) => sum + s.summary.net_profit, 0);
        },
        // Omset pesanan online yang sudah dibayar tapi belum selesai (belum dihitung sebagai pendapatan)
        get inProgressRevenue() {
            return this.sales
                .filter(s => s.status === 'Dibayar' || s.status === 'Dikirim')
                .reduce((sum, s) => sum + s.summary.gross_revenue, 0);
        },
        // Jumlah pesanan online yang masih berjalan (belum selesai / batal)
        get activeOrderCount() {
            return this.activeSales.length;
        },
        get lowStockProducts() {
            return this.products.filter(p => p.stock <= 3);
        },

        // Sapaan & tanggal di kepala dashboard
        get greeting() {
            const h = new Date().getHours();
            return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
        },
        get todayLabel() {
            return new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        },
        // Hal yang perlu ditindaklanjuti (hanya yang jumlahnya > 0)
        get attention() {
            const c = this.saleCounts;
            return [
                { key: 'Pending', icon: 'clock', label: 'Menunggu pembayaran', count: c.Pending, tab: 'sales', filter: 'Pending', tone: 'amber' },
                { key: 'Dibayar', icon: 'card', label: 'Sudah dibayar, perlu dikirim', count: c.Dibayar, tab: 'sales', filter: 'Dibayar', tone: 'brand' },
                { key: 'Dikirim', icon: 'truck', label: 'Dalam pengiriman', count: c.Dikirim, tab: 'sales', filter: 'Dikirim', tone: 'brand' },
                { key: 'stok', icon: 'alert', label: 'Stok hampir habis', count: this.lowStockProducts.length, tab: 'products', filter: null, tone: 'red' }
            ].filter(a => a.count > 0);
        },
        goTo(tab, filter = null) {
            if (filter) this.saleFilter = filter;
            this.activeTab = tab;
        },
        // 5 transaksi terakhir (semua jenis), terbaru di atas
        get recentSales() {
            return [...this.sales].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);
        },
        // Video latar: tombol suara; video otomatis berhenti saat tab lain dibuka
        toggleSound() {
            const v = this.$refs && this.$refs.heroVideo;
            this.soundOn = !this.soundOn;
            if (!v) return;
            v.muted = !this.soundOn;
            if (this.soundOn) { v.volume = 0.6; if (v.paused) { const r = v.play(); if (r && r.catch) r.catch(() => {}); } }
        },
        syncVideo() {
            const v = this.$refs && this.$refs.heroVideo;
            if (!v) return;
            if (this.activeTab === 'dashboard' && !this.userPaused) { const r = v.play(); if (r && r.catch) r.catch(() => {}); }
            else { v.pause(); }
        },

        // =====================================================================
        // PRODUK: tambah / edit / hapus
        // =====================================================================
        openProductModal(p = null) {
            this.rememberFocus();
            this.editingProductId = p ? p.id : null;
            this.newProduct = p
                ? { name: p.name, category: p.category, base_price: p.base_price, sell_price: p.sell_price, stock: p.stock }
                : blankProduct();
            this.modalError = '';
            this.showProductModal = true;
            this.focusFirst('dlg-product');
        },
        closeProductModal() {
            this.showProductModal = false;
            this.modalError = '';
            this.restoreFocus();
        },
        // Margin per pcs untuk pratinjau di form
        get productMargin() { return num(this.newProduct.sell_price) - num(this.newProduct.base_price); },
        get productMarginPct() {
            const sell = num(this.newProduct.sell_price);
            return sell > 0 ? Math.round((this.productMargin / sell) * 100) : 0;
        },
        submitProduct() {
            const wasEditing = !!this.editingProductId;
            const result = wasEditing
                ? DB.updateProduct(this.editingProductId, this.newProduct)
                : DB.addProduct(this.newProduct);
            if (!result.ok) { this.setModalError(result.error); return; }

            this.closeProductModal();
            this.refreshData();
            this.notify(wasEditing ? 'Produk berhasil diperbarui' : 'Produk berhasil ditambahkan');
        },
        deleteProduct(p) {
            this.ask({
                title: 'Hapus produk?',
                message: `“${p.name}” akan dihapus dari daftar produk. Riwayat transaksi lama tetap tersimpan.`,
                confirmText: 'Hapus produk',
                action: () => {
                    const result = DB.deleteProduct(p.id);
                    if (!result.ok) { this.notify(result.error, 'error'); return; }
                    this.refreshData();
                    this.notify('Produk dihapus');
                }
            });
        },

        // =====================================================================
        // RESTOK
        // =====================================================================
        // prefill = produk (dari peringatan stok menipis) atau catatan katalog yang ingin langsung dipilih
        openPurchaseModal(prefill = null) {
            if (!this.catalog.length) {
                this.notify('Isi katalog produk dulu sebelum restok.', 'error');
                this.openCatalogPage();
                return;
            }
            this.rememberFocus();
            this.editingPurchaseId = null;
            this.newPurchase = blankPurchase();
            if (prefill) {
                const cid = prefill.catalog_id || (this.catalog.some(c => c.id === prefill.id) ? prefill.id : '');
                if (cid && this.catalog.some(c => c.id === cid)) this.newPurchase.catalog_id = cid;
            }
            this.modalError = '';
            this.showPurchaseModal = true;
            this.focusFirst('dlg-purchase');
        },
        // r = catatan restok yang diubah
        editPurchase(r) {
            if (!r.catalog_id || !this.catalog.some(c => c.id === r.catalog_id)) {
                this.notify(r.catalog_id ? 'Produk restok ini sudah dihapus dari katalog.' : 'Restok lama (format sebelumnya) tidak bisa diedit. Hapus lalu catat ulang.', 'error');
                return;
            }
            this.rememberFocus();
            this.editingPurchaseId = r.id;
            this.newPurchase = {
                catalog_id: r.catalog_id, consigned: !!r.consigned, consignor: r.consignor || '', qty: r.qty_input, unit: r.unit || 'pcs',
                packing_cost: r.packing_cost || '', shipping_cost: r.shipping_cost || '', note: r.note || ''
            };
            this.modalError = '';
            this.showPurchaseModal = true;
            this.focusFirst('dlg-purchase');
        },
        deletePurchase(r) {
            this.ask({
                title: 'Hapus catatan restok?',
                message: `${r.id} (${r.items.reduce((n, i) => n + i.qty, 0)} pcs) akan dihapus. Stok produk dikurangi sesuai restok ini dan HPP dihitung mundur. Ditolak kalau sebagian barangnya sudah terjual.`,
                confirmText: 'Hapus restok',
                action: () => {
                    const result = DB.deletePurchase(r.id);
                    if (!result.ok) { this.notify(result.error, 'error'); return; }
                    this.refreshData();
                    this.notify('Restok dihapus. Stok dan HPP disesuaikan.');
                }
            });
        },
        closePurchaseModal() {
            this.showPurchaseModal = false;
            this.modalError = '';
            this.restoreFocus();
        },
        // Catatan katalog yang dipilih di form restok
        get restockCat() { return this.catalog.find(c => c.id === this.newPurchase.catalog_id) || null; },
        onRestockProduct() {
            this.modalError = '';
            this.newPurchase.unit = 'pcs'; // satuan kembali ke Pcs saat ganti produk
        },
        // Pratinjau biaya restok
        get previewRestockPcs() {
            const c = this.restockCat, q = Math.floor(num(this.newPurchase.qty));
            return c ? (this.newPurchase.unit === 'box' ? q * c.pcs_per_box : q) : 0;
        },
        get previewRestockBuyPcs() { const c = this.restockCat; return c ? Math.round(DB.perPcs(c.buy_price, c.buy_unit, c.pcs_per_box)) : 0; },
        get previewRestockSubtotal() { return this.previewRestockPcs * this.previewRestockBuyPcs; },
        get previewRestockCosts() { return num(this.newPurchase.packing_cost) + num(this.newPurchase.shipping_cost); },
        get previewRestockTotal() { return this.previewRestockSubtotal + this.previewRestockCosts; },
        get previewRestockHppPcs() { return this.previewRestockPcs > 0 ? this.previewRestockTotal / this.previewRestockPcs : 0; },
        submitPurchase() {
            const wasEditing = !!this.editingPurchaseId;
            const result = wasEditing
                ? DB.updatePurchase(this.editingPurchaseId, this.newPurchase)
                : DB.addPurchase(this.newPurchase);
            if (!result.ok) { this.setModalError(result.error); return; }
            this.closePurchaseModal();
            this.refreshData();
            this.notify(wasEditing ? 'Restok diperbarui. Stok dan HPP dihitung ulang.' : 'Restok dicatat. Stok dan HPP diperbarui.');
            this.activeTab = 'purchases';
        },

        // =====================================================================
        // KATALOG PRODUK (Master Produk): halaman + modal tambah / edit / hapus
        // =====================================================================
        openCatalogPage() { this.activeTab = 'catalog'; },
        unitLabel(u) { return u === 'box' ? 'Box' : 'Pcs'; },
        // "Rp 50.000 / Box"
        catPrice(v, u) { return this.formatRupiah(v) + ' / ' + this.unitLabel(u); },
        // Ekuivalen per pcs, hanya jika satuannya Box
        catPerPcs(v, u, perBox) { return u === 'box' ? '≈ ' + this.formatRupiah(Math.round(DB.perPcs(v, u, perBox))) + ' / Pcs' : ''; },
        get sortedCatalog() { return [...this.catalog].sort((a, b) => a.name.localeCompare(b.name, 'id')); },
        get filteredCatalog() {
            const q = (this.catalogSearch || '').trim().toLowerCase();
            const list = q ? this.catalog.filter(c => c.name.toLowerCase().includes(q)) : this.catalog;
            return [...list].sort((a, b) => a.name.localeCompare(b.name, 'id'));
        },
        // Form memakai satuan Box? (menampilkan kolom "Isi per box")
        get catalogUsesBox() { const c = this.newCatalog; return c.buy_unit === 'box' || c.sell_unit === 'box' || c.nasa_unit === 'box'; },
        // Pratinjau margin per pcs di form
        get catalogMarginPcs() {
            const c = this.newCatalog, pb = c.pcs_per_box;
            return DB.perPcs(c.sell_price, c.sell_unit, pb) - DB.perPcs(c.buy_price, c.buy_unit, pb);
        },
        openCatalogModal(c = null) {
            this.rememberFocus();
            this.editingCatalogId = c ? c.id : null;
            this.newCatalog = c
                ? { name: c.name, buy_price: c.buy_price, buy_unit: c.buy_unit, sell_price: c.sell_price, sell_unit: c.sell_unit,
                    nasa_points: c.nasa_points, nasa_unit: c.nasa_unit, pcs_per_box: c.pcs_per_box > 1 ? c.pcs_per_box : '' }
                : blankCatalog();
            this.modalError = '';
            this.showCatalogModal = true;
            this.focusFirst('dlg-catalog');
        },
        closeCatalogModal() {
            this.showCatalogModal = false;
            this.modalError = '';
            this.restoreFocus();
        },
        submitCatalog() {
            const wasEditing = !!this.editingCatalogId;
            const result = wasEditing ? DB.updateCatalog(this.editingCatalogId, this.newCatalog) : DB.addCatalog(this.newCatalog);
            if (!result.ok) { this.setModalError(result.error); return; }
            this.closeCatalogModal();
            this.refreshData();
            this.notify(wasEditing ? 'Catatan produk diperbarui' : 'Produk ditambahkan ke katalog');
        },
        deleteCatalog(c) {
            this.ask({
                title: 'Hapus dari katalog?',
                message: `“${c.name}” dihapus dari katalog. Stok, produk, dan riwayat yang sudah ada tidak berubah, tapi produk ini tidak bisa direstok lagi sampai ditambahkan kembali.`,
                confirmText: 'Hapus catatan',
                action: () => {
                    const result = DB.deleteCatalog(c.id);
                    if (!result.ok) { this.notify(result.error, 'error'); return; }
                    this.refreshData();
                    this.notify('Catatan produk dihapus');
                }
            });
        },

        // =====================================================================
        // PENJUALAN: form transaksi (modal 4 slide)
        // =====================================================================
        addSaleItemRow() {
            this.newSale.items.push({ product_id: '', qty: 1, sell_price: '' });
        },
        removeSaleItemRow(index) {
            if (this.newSale.items.length > 1) this.newSale.items.splice(index, 1);
        },
        onProductSelectForSale(index) {
            const prod = this.saleProd(this.newSale.items[index].product_id);
            if (prod) this.newSale.items[index].sell_price = prod.sell_price;
            this.modalError = '';
        },

        // Sumber produk form transaksi = Master Produk (katalog). Produk katalog yang belum pernah direstok
        // ikut tampil (id 'CAT:...', stok 0) dan dibuat otomatis saat transaksi disimpan.
        get saleProducts() {
            const list = this.products.map(p => ({ id: p.id, name: p.name, stock: p.stock, sell_price: p.sell_price, base_price: p.base_price, catalog_id: p.catalog_id }));
            const have = new Set(this.products.map(p => p.catalog_id).filter(Boolean));
            const names = new Set(this.products.map(p => p.name.trim().toLowerCase()));
            this.catalog.forEach(cat => {
                if (have.has(cat.id) || names.has(String(cat.name).trim().toLowerCase())) return;
                list.push({ id: 'CAT:' + cat.id, name: cat.name, stock: 0, catalog_id: cat.id,
                    sell_price: Math.round(DB.perPcs(cat.sell_price, cat.sell_unit, cat.pcs_per_box)),
                    base_price: Math.round(DB.perPcs(cat.buy_price, cat.buy_unit, cat.pcs_per_box)) });
            });
            return list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
        },
        saleProd(id) { return this.saleProducts.find(p => p.id === id); },
        nasaPerPcs(prod) {
            const cat = prod && prod.catalog_id ? this.catalog.find(c => c.id === prod.catalog_id) : null;
            return cat ? Math.round(DB.perPcs(num(cat.nasa_points), cat.nasa_unit, cat.pcs_per_box) * 100) / 100 : 0;
        },
        itemNasa(item) { return Math.round(this.nasaPerPcs(this.saleProd(item.product_id)) * Math.floor(num(item.qty)) * 100) / 100; },
        // Total Poin NASA otomatis (dari katalog x qty) dan yang dipakai (manual kalau diubah pengguna)
        get saleNasaAuto() { return Math.round(this.newSale.items.reduce((n, i) => n + this.itemNasa(i), 0) * 100) / 100; },
        get saleNasaTotal() {
            const s = this.newSale;
            return s.nasa_manual && String(s.nasa_points).trim() !== '' ? Math.max(0, num(s.nasa_points)) : this.saleNasaAuto;
        },
        // Nilai yang ditampilkan di kolom Total Poin NASA
        get nasaField() { return this.newSale.nasa_manual ? this.newSale.nasa_points : this.saleNasaAuto; },
        setNasaManual(v) { this.newSale.nasa_manual = true; this.newSale.nasa_points = v; },
        resetNasaAuto() { this.newSale.nasa_manual = false; this.newSale.nasa_points = ''; },
        fmtPoin(n) { return (Math.round(num(n) * 100) / 100).toLocaleString('id-ID'); },
        // Berapa pcs yang akan benar-benar dipotong dari stok untuk satu produk
        willTake(productId) {
            if (this.newSale.stock_mode === 'none') return 0;
            return Math.min(this.requestedQty(productId), Math.max(0, this.availableStock(productId)));
        },
        get saleStockShort() {
            return [...new Set(this.newSale.items.map(i => i.product_id).filter(Boolean))].filter(id => this.requestedQty(id) > Math.max(0, this.availableStock(id)));
        },

        // Stok yang bisa dipakai pesanan ini: stok sekarang + stok yang sudah terpotong oleh transaksi ini (saat edit)
        availableStock(productId) {
            const prod = this.saleProd(productId);
            if (!prod) return 0;
            let back = 0;
            const old = this.editingSaleId && this.sales.find(s => s.id === this.editingSaleId);
            if (old && ['Dibayar', 'Dikirim', 'Selesai'].includes(old.status)) {
                back = old.items.filter(i => i.product_id === productId).reduce((n, i) => n + (i.stock_taken !== undefined ? i.stock_taken : i.qty), 0);
            }
            return Math.max(0, prod.stock) + back;
        },
        // Jumlah yang diminta untuk satu produk di seluruh baris form
        requestedQty(productId) {
            return this.newSale.items.filter(i => i.product_id === productId).reduce((n, i) => n + Math.floor(num(i.qty)), 0);
        },
        get saleIsOffline() { return this.newSale.channel === 'Offline'; },
        // Edit transaksi lama (sebelum ada data pemesan): data pemesan & pembayaran tidak diwajibkan
        get saleIsLegacy() {
            if (!this.editingSaleId) return false;
            const old = this.sales.find(s => s.id === this.editingSaleId);
            return !!old && !old.customer;
        },
        get statusChoices() { return [...STATUS_FLOW, 'Batal']; },

        // Preview laba (aman dari NaN: field kosong dianggap 0)
        get previewSaleGross() {
            return this.newSale.items.reduce((sum, item) => sum + num(item.sell_price) * num(item.qty), 0);
        },
        get previewSaleHpp() {
            return this.newSale.items.reduce((sum, item) => {
                const prod = this.saleProd(item.product_id);
                return sum + (prod ? prod.base_price : 0) * num(item.qty);
            }, 0);
        },
        // Perantara (ongkir) dalam Rupiah: nominal, atau persen dari omset
        get previewMiddleman() {
            const v = num(this.newSale.middleman_value);
            return this.newSale.middleman_mode === 'percent' ? Math.round(this.previewSaleGross * v / 100) : v;
        },
        get previewSaleExpenses() {
            const n = this.newSale;
            return num(n.packing_fee) + num(n.platform_admin_fee) + this.previewMiddleman + num(n.other_cost) + num(n.pac_commission);
        },
        get previewSaleNetProfit() {
            return this.previewSaleGross - this.previewSaleHpp - this.previewSaleExpenses;
        },

        // ---------- Auto-complete pemesan (riwayat localStorage) ----------
        get customerSuggestions() {
            if (!this.showCustSuggest) return [];
            const q = (this.newSale.customer_name || '').trim().toLowerCase();
            const list = DB.searchCustomers(q, 6);
            // sembunyikan kalau sudah persis sama dengan satu-satunya hasil
            return list.length === 1 && list[0].name.toLowerCase() === q && this.newSale.customer_phone === list[0].phone ? [] : list;
        },
        pickCustomer(c) {
            this.newSale.customer_name = c.name;
            this.newSale.customer_phone = c.phone || '';
            this.newSale.customer_address = c.address || '';
            this.showCustSuggest = false;
            this.modalError = '';
        },
        // Nama diketik lengkap & cocok dengan satu pemesan: isi otomatis HP/alamat yang masih kosong
        autofillCustomer() {
            const q = (this.newSale.customer_name || '').trim().toLowerCase();
            if (!q) return;
            const same = this.customers.filter(c => c.name.trim().toLowerCase() === q);
            if (same.length === 1) {
                if (!this.newSale.customer_phone) this.newSale.customer_phone = same[0].phone || '';
                if (!this.newSale.customer_address) this.newSale.customer_address = same[0].address || '';
            }
        },
        // Pilihan nama petugas dari riwayat (terbaru dulu), disaring sesuai ketikan
        get processorChoices() {
            const q = (this.newSale.processed_by || '').trim().toLowerCase();
            return [...this.processors]
                .sort((a, b) => String(b.last_used).localeCompare(String(a.last_used)))
                .filter(p => !q || (p.name.toLowerCase().includes(q) && p.name.toLowerCase() !== q))
                .slice(0, 6);
        },

        // ---------- Resi otomatis ----------
        ensureTracking() {
            if (this.saleIsOffline) { this.newSale.tracking_no = ''; return; }
            if (!this.newSale.tracking_no) this.newSale.tracking_no = DB.newTrackingNo();
        },
        onChannelChange() {
            this.modalError = '';
            if (this.saleIsOffline) this.newSale.status = 'Selesai';
            else if (this.newSale.status === 'Selesai' && !this.editingSaleId) this.newSale.status = 'Pending';
            this.ensureTracking();
        },
        copyTracking() {
            const t = this.newSale.tracking_no;
            if (!t) return;
            try { navigator.clipboard.writeText(t).then(() => this.notify('No. resi disalin'), () => this.notify('Gagal menyalin', 'error')); }
            catch (e) { this.notify('Gagal menyalin', 'error'); }
        },

        // ---------- Validasi per slide ----------
        validateStep(n) {
            const s = this.newSale, legacy = this.saleIsLegacy, offline = this.saleIsOffline;
            if (n === 1) {
                if (legacy) return '';
                if (!String(s.customer_name).trim()) return 'Nama pemesan wajib diisi.';
                const ph = DB.digits(s.customer_phone);
                if (!offline && !ph) return 'No. HP pemesan wajib diisi untuk pesanan online.';
                if (ph && (ph.length < 8 || ph.length > 15)) return 'No. HP harus 8 sampai 15 angka.';
                if (!offline && String(s.customer_address).trim().length < 5) return 'Alamat pemesan wajib diisi lengkap untuk pesanan online.';
            }
            if (n === 2) {
                if (!s.items.length) return 'Pilih minimal 1 produk.';
                for (const [i, it] of s.items.entries()) {
                    const prod = this.saleProd(it.product_id);
                    if (!prod) return `Produk baris ${i + 1} belum dipilih.`;
                    if (Math.floor(num(it.qty)) < 1) return `Qty "${prod.name}" minimal 1.`;
                    if (num(it.sell_price) < 0) return `Harga jual "${prod.name}" tidak boleh negatif.`;
                }
                if (s.nasa_manual && num(s.nasa_points) < 0) return 'Total Poin NASA tidak boleh negatif.';
            }
            if (n === 3) {
                if ([s.other_cost, s.pac_commission, s.packing_fee, s.platform_admin_fee, s.middleman_value].some(v => num(v) < 0)) return 'Nominal tidak boleh negatif.';
                if (s.middleman_mode === 'percent' && num(s.middleman_value) > 100) return 'Persentase perantara maksimal 100%.';
                if (!legacy && !s.payment_method) return 'Pilih jenis pembayaran.';
            }
            return '';
        },
        // Maju / mundur antar slide
        setStep(n) {
            this.saleStep = n;
            this.modalError = '';
            this.$nextTick(() => {
                document.querySelectorAll('#dlg-sale .modal-body').forEach(el => el.scrollTo({ top: 0 }));
                const f = document.querySelector(`#dlg-sale [data-step="${n}"] [data-autofocus]`);
                if (f) f.focus();
            });
        },
        nextStep() {
            const err = this.validateStep(this.saleStep);
            if (err) { this.setModalError(err); return; }
            if (this.saleStep === 3) this.ensureTracking();
            if (this.saleStep < SALE_STEPS.length) this.setStep(this.saleStep + 1);
        },
        prevStep() { if (this.saleStep > 1) this.setStep(this.saleStep - 1); },
        // Klik indikator slide: mundur bebas, maju harus lolos validasi slide yang dilewati
        goStep(n) {
            if (n <= this.saleStep) { this.setStep(n); return; }
            for (let i = this.saleStep; i < n; i++) {
                const err = this.validateStep(i);
                if (err) { this.saleStep = i; this.setModalError(err); return; }
            }
            this.ensureTracking();
            this.setStep(n);
        },
        // Enter di form: pindah slide; simpan hanya di slide terakhir
        onSaleEnter() { if (this.saleStep < SALE_STEPS.length) this.nextStep(); else this.submitSale(); },

        // s = transaksi yang diedit; kosong = catat baru
        openSaleModal(s = null) {
            this.rememberFocus();
            this.editingSaleId = s ? s.id : null;
            this.saleStep = 1;
            this.showCustSuggest = false;
            this.saleDraftRestored = false;
            this.newSale = s
                ? {
                    ...blankSale(),
                    channel: s.channel,
                    status: s.status,
                    customer_name: s.customer ? s.customer.name : '', customer_phone: s.customer ? s.customer.phone : '', customer_address: s.customer ? s.customer.address : '',
                    packing_fee: s.expenses.packing_fee,
                    platform_admin_fee: s.expenses.platform_admin_fee,
                    other_cost: s.expenses.other_cost || '', pac_commission: s.expenses.pac_commission || '',
                    other_cost_note: s.other_cost_note || '',
                    middleman_mode: s.middleman ? s.middleman.mode : 'nominal',
                    middleman_value: s.middleman ? s.middleman.value : (s.expenses.seller_shipping || ''),
                    free_product: s.free_product || '',
                    payment_method: s.payment_method || '',
                    stock_mode: s.stock_mode === 'none' ? 'none' : 'deduct',
                    nasa_points: s.nasa && s.nasa.manual ? s.nasa.total : '', nasa_manual: !!(s.nasa && s.nasa.manual),
                    testimonial: !!s.testimonial, social: s.social || '', tracking_no: s.tracking_no || '', processed_by: s.processed_by || '',
                    items: s.items.map(i => ({ product_id: i.product_id, qty: i.qty, sell_price: i.sell_price }))
                }
                : blankSale();
            // Catat baru: lanjutkan draf yang belum selesai (tidak hilang saat modal ditutup)
            if (!s) {
                const dr = this.loadSaleDraft();
                if (dr) { this.newSale = { ...blankSale(), ...dr.sale, items: dr.sale.items.map(i => ({ ...i })) }; this.saleStep = dr.step; this.saleDraftRestored = true; }
            }
            this.ensureTracking();
            this.modalError = '';
            this.showSaleModal = true;
            this.focusFirst('dlg-sale');
        },
        // ---- Draf form transaksi: tersimpan di browser sampai transaksi selesai disimpan ----
        saleDirty() {
            const strip = o => JSON.stringify({ ...o, tracking_no: '' });
            return strip(this.newSale) !== strip(blankSale());
        },
        loadSaleDraft() {
            try {
                const dr = JSON.parse(localStorage.getItem(SALE_DRAFT_KEY) || 'null');
                if (dr && dr.sale && Array.isArray(dr.sale.items) && dr.sale.items.length) return { sale: dr.sale, step: Math.min(4, Math.max(1, Number(dr.step) || 1)) };
            } catch (e) {}
            return null;
        },
        saveSaleDraft() {
            try {
                if (this.editingSaleId || !this.saleDirty()) { localStorage.removeItem(SALE_DRAFT_KEY); return; }
                localStorage.setItem(SALE_DRAFT_KEY, JSON.stringify({ sale: this.newSale, step: this.saleStep }));
            } catch (e) {}
        },
        clearSaleDraft() { try { localStorage.removeItem(SALE_DRAFT_KEY); } catch (e) {} },
        resetSaleForm() {
            this.clearSaleDraft();
            this.newSale = blankSale(); this.saleStep = 1; this.saleDraftRestored = false; this.modalError = '';
            this.ensureTracking();
        },
        closeSaleModal(discard = false) {
            if (discard) this.clearSaleDraft(); else this.saveSaleDraft();
            this.saleDraftRestored = false;
            this.showSaleModal = false;
            this.showCustSuggest = false;
            this.modalError = '';
            this.restoreFocus();
        },
        submitSale() {
            // Periksa semua slide; kalau ada yang bermasalah, kembali ke slide itu
            for (let n = 1; n <= 3; n++) {
                const err = this.validateStep(n);
                if (err) { this.saleStep = n; this.setModalError(err); return; }
            }
            const editId = this.editingSaleId;
            const wasEditing = !!editId;
            const result = wasEditing
                ? DB.updateSale(editId, this.newSale)
                : DB.addSale(this.newSale);
            if (!result.ok) {
                // pesan stok → slide Produk; lainnya tetap di slide ini
                if (/stok/i.test(result.error)) this.saleStep = 2;
                this.setModalError(result.error); return;
            }

            // Offline / Selesai / Batal tidak tampil di tab Penjualan: arahkan user ke Riwayat
            const toHistory = this.newSale.channel === 'Offline' || !ACTIVE_STATUSES.includes(this.newSale.status);
            this.closeSaleModal(true);
            this.refreshData();
            this.notify((wasEditing ? 'Transaksi diperbarui' : 'Penjualan dicatat') + (toHistory ? '. Lihat di tab Riwayat.' : ''));
        },

        // =====================================================================
        // PENJUALAN: daftar, filter, alur status
        // =====================================================================
        isOffline(s) { return s.channel === 'Offline'; },
        // Ikon kecil per channel untuk avatar kartu
        channelIcon(s) {
            return { 'Offline': 'store', 'WhatsApp': 'chat', 'TikTok Shop': 'music' }[s.channel] || 'bag';
        },

        isActive(s) { return !this.isOffline(s) && ACTIVE_STATUSES.includes(s.status); },
        // Hanya pesanan online yang masih berjalan
        get activeSales() { return this.sales.filter(s => this.isActive(s)); },
        // Nilai (omset) semua pesanan aktif
        get activeValue() { return this.activeSales.reduce((sum, s) => sum + s.summary.gross_revenue, 0); },
        // Jumlah pesanan aktif per tab filter
        get saleCounts() {
            const c = { all: 0, Pending: 0, Dibayar: 0, Dikirim: 0 };
            this.activeSales.forEach(s => { c.all++; c[s.status]++; });
            return c;
        },
        get filteredSales() {
            return this.saleFilter === 'all' ? this.activeSales : this.activeSales.filter(s => s.status === this.saleFilter);
        },

        // Status berikutnya dalam alur; null kalau offline / sudah selesai / batal
        nextStatus(s) {
            if (this.isOffline(s)) return null;
            const i = STATUS_FLOW.indexOf(s.status);
            return i >= 0 && i < STATUS_FLOW.length - 1 ? STATUS_FLOW[i + 1] : null;
        },
        canCancel(s) {
            return !this.isOffline(s) && s.status !== 'Selesai' && s.status !== 'Batal';
        },
        // Tombol "lanjut": pindahkan pesanan ke langkah berikutnya
        advanceSale(s) {
            const next = this.nextStatus(s);
            if (!next) return;
            const result = DB.updateSaleStatus(s.id, next);
            if (!result.ok) this.notify(result.error, 'error'); // mis. stok tidak cukup
            else this.notify(next === 'Selesai' ? 'Pesanan selesai dan dipindah ke Riwayat' : 'Status: ' + this.statusInfo[next].label);
            this.refreshData();
        },
        cancelSale(s) {
            const restock = ['Dibayar', 'Dikirim'].includes(s.status) ? ' Stok produk akan dikembalikan.' : '';
            this.ask({
                title: 'Batalkan pesanan?',
                message: `Pesanan ${s.id} akan ditandai batal.${restock}`,
                confirmText: 'Ya, batalkan',
                cancelText: 'Kembali',
                action: () => {
                    const result = DB.updateSaleStatus(s.id, 'Batal');
                    if (!result.ok) this.notify(result.error, 'error');
                    else this.notify('Pesanan dibatalkan dan dipindah ke Riwayat');
                    this.refreshData();
                }
            });
        },
        deleteSale(s) {
            const restock = ['Dibayar', 'Dikirim', 'Selesai'].includes(s.status) ? ' Stok produk akan dikembalikan.' : '';
            this.ask({
                title: 'Hapus transaksi?',
                message: `Transaksi ${s.id} akan dihapus permanen.${restock}`,
                confirmText: 'Hapus transaksi',
                action: () => {
                    const result = DB.deleteSale(s.id);
                    if (!result.ok) { this.notify(result.error, 'error'); return; }
                    if (this.detailId === s.id) { this.showDetailModal = false; this.detailId = null; }
                    this.refreshData();
                    this.notify('Transaksi dihapus');
                }
            });
        },

        // =====================================================================
        // RIWAYAT: laporan, grafik, daftar, detail
        // =====================================================================
        // Hitung ulang laporan periode + daftar riwayat (dipanggil saat data / filter berubah)
        recompute() {
            const r = Report.range(this.period, this.customFrom, this.customTo);
            this.report = Report.build(this.sales, this.period, this.customFrom, this.customTo);
            this.dashMonth = Report.build(this.sales, 'month');
            this.dashWeek = Report.build(this.sales, '7d');
            this.histBase = this.sales.filter(s => !this.isActive(s) && Report.inRange(Report.whenOf(s), r));

            let list = this.histBase;
            if (this.histStatus !== 'all') list = list.filter(s => s.status === this.histStatus);
            if (this.histChannel !== 'all') list = list.filter(s => s.channel === this.histChannel);
            const q = (this.histSearch || '').trim().toLowerCase();
            if (q) {
                list = list.filter(s =>
                    String(s.id).toLowerCase().includes(q) ||
                    String(s.channel).toLowerCase().includes(q) ||
                    (s.customer && String(s.customer.name).toLowerCase().includes(q)) ||
                    String(s.tracking_no || '').toLowerCase().includes(q) ||
                    (s.items || []).some(i => String(i.product_name).toLowerCase().includes(q)));
            }
            const t = s => Report.whenOf(s).getTime();
            const sorters = {
                new: (a, b) => t(b) - t(a),
                old: (a, b) => t(a) - t(b),
                high: (a, b) => b.summary.gross_revenue - a.summary.gross_revenue,
                low: (a, b) => a.summary.gross_revenue - b.summary.gross_revenue
            };
            this.histList = [...list].sort(sorters[this.histSort] || sorters.new);
            this.renderCharts(0);
        },
        get histVisible() { return this.histList.slice(0, this.histLimit); },
        get histCounts() {
            const c = { all: this.histBase.length, Selesai: 0, Batal: 0 };
            this.histBase.forEach(s => { if (c[s.status] !== undefined) c[s.status]++; });
            return c;
        },
        // Channel yang pernah dipakai di riwayat (untuk dropdown filter)
        get histChannels() {
            return [...new Set(this.sales.filter(s => !this.isActive(s)).map(s => s.channel))].sort();
        },
        get chartsAvailable() { return Charts.available(); },
        // Tampilkan tabel jika pengguna memilih, atau Chart.js tidak termuat (mis. offline)
        get showTables() { return this.chartTable || !Charts.available(); },
        get periodLabel() { return this.report.rangeLabel; },
        // Tanggal "mulai" tidak boleh melewati "sampai"
        setPeriod(key) { this.period = key; },
        resetHistFilters() {
            this.histStatus = 'all'; this.histChannel = 'all'; this.histSearch = ''; this.histSort = 'new';
        },
        get histFiltered() {
            return this.histStatus !== 'all' || this.histChannel !== 'all' || !!this.histSearch;
        },

        // Perubahan vs periode sebelumnya, siap tampil. null = tidak ada pembanding.
        deltaView(key, rep = this.report) {
            if (!rep.hasPrev) return null;
            const d = rep.delta[key];
            if (d === null) return { dir: 'up', text: 'Baru' };
            const pct = Math.abs(d.pct).toLocaleString('id-ID', { maximumFractionDigits: 1 });
            return { dir: d.dir, text: d.dir === 'flat' ? 'Tetap' : pct + '%' };
        },
        deltaArrow(dir) { return { up: 'trend-up', down: 'trend-down', flat: 'minus' }[dir]; },
        pct(n) { return (n || 0).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%'; },

        // Gambar ulang grafik (ditunda sedikit supaya DOM sudah tampil)
        renderCharts(delay = 0) {
            clearTimeout(this._chartTimer);
            if (this.activeTab !== 'history' && this.activeTab !== 'dashboard') return;
            this._chartTimer = setTimeout(() => {
                const raw = x => (typeof Alpine !== 'undefined' && Alpine.raw) ? Alpine.raw(x) : x;
                if (this.activeTab === 'dashboard') {
                    if (Charts.available() && this.dashWeek.kpi.count) Charts.trend('chart-dash', raw(this.dashWeek).trend);
                    else Charts.clear('chart-dash');
                    return;
                }
                if (!Charts.available() || this.chartTable || !this.report.kpi.count) { Charts.clearAll(); return; }
                const rep = raw(this.report);
                Charts.trend('chart-trend', rep.trend);
                Charts.channels('chart-channel', rep.channels);
                Charts.products('chart-product', rep.products);
            }, delay);
        },

        // =====================================================================
        // DATA & BACKUP, EKSPOR EXCEL
        // =====================================================================
        openDataModal() {
            this.rememberFocus();
            this.modalError = '';
            this.showDataModal = true;
            this.focusFirst('dlg-data');
        },
        closeDataModal() {
            this.showDataModal = false;
            this.modalError = '';
            this.restoreFocus();
        },
        get hasData() { return this.products.length + this.purchases.length + this.sales.length > 0; },
        // Ingatkan backup kalau belum pernah atau sudah >= 7 hari (hanya jika ada data)
        get backupDays() { return this.lastBackup ? Math.floor((Date.now() - new Date(this.lastBackup).getTime()) / 86400000) : null; },
        get backupStale() { return this.hasData && (this.backupDays === null || this.backupDays >= 7); },
        get backupLabel() {
            if (!this.lastBackup) return 'Belum pernah backup.';
            const d = this.backupDays;
            return 'Backup terakhir: ' + this.formatDate(this.lastBackup) + (d >= 1 ? ' (' + d + ' hari lalu)' : ' (hari ini)');
        },
        downloadBackup() {
            try {
                Backup.download();
                this.lastBackup = Backup.lastBackup();
                this.notify('Backup diunduh. Simpan file di tempat aman.');
            } catch (e) { console.error(e); this.notify('Gagal membuat backup: ' + this.errText(e), 'error'); }
        },
        exportExcelAll() {
            try { Backup.exportAll(); const n = Backup.counts(); this.notify(`Excel diunduh: ${n.sales} transaksi, ${n.products} produk, ${n.purchases} restok, ${n.teamSales} catatan tim`); }
            catch (e) { console.error(e); this.notify('Gagal membuat file Excel: ' + this.errText(e), 'error'); }
        },
        exportHistoryExcel() {
            if (!this.histList.length) { this.notify('Tidak ada data untuk diekspor', 'error'); return; }
            try { Backup.exportSales(this.histList, 'Riwayat'); this.notify('Excel diunduh (' + this.histList.length + ' transaksi)'); }
            catch (e) { console.error(e); this.notify('Gagal membuat file Excel: ' + this.errText(e), 'error'); }
        },
        // Teks error yang ramah (ReferenceError = file pendukung belum termuat)
        errText(e) {
            return e instanceof ReferenceError ? 'file pendukung belum termuat (' + e.message + '). Pastikan xlsx.js, backup.js, dan report.js ada satu folder dengan index.html.' : (e && e.message) || 'tidak diketahui';
        },
        // File backup dipilih: periksa dulu, lalu minta konfirmasi sebelum mengganti data
        onRestoreFile(ev) {
            const input = ev.target, file = input.files && input.files[0];
            if (!file) return;
            const reset = () => { input.value = ''; };
            if (file.size > 20 * 1024 * 1024) { reset(); this.setModalError('File terlalu besar untuk backup Berkah.Intann.'); return; }
            file.text().then(text => {
                reset();
                const v = Backup.validate(text);
                if (!v.ok) { this.setModalError(v.error); return; }
                this.modalError = '';
                this.askRestore(v);
            }).catch(() => { reset(); this.setModalError('File tidak bisa dibaca.'); });
        },
        askRestore(v) {
            const c = v.counts;
            this.ask({
                title: 'Pulihkan data dari backup?',
                message: `Semua data saat ini diganti dengan ${c.products} produk, ${c.purchases} restok, dan ${c.sales} transaksi` +
                    (v.exported_at ? ` (backup ${this.formatDate(v.exported_at)})` : '') +
                    (this.hasData ? '. Backup data saat ini diunduh dulu sebagai pengaman.' : '.'),
                confirmText: 'Ya, pulihkan',
                cancelText: 'Batal',
                action: () => {
                    if (this.hasData) { try { Backup.download(); this.lastBackup = Backup.lastBackup(); } catch (e) {} }
                    const r = Backup.restore(v.data);
                    if (!r.ok) { this.setModalError(r.error); return; }
                    this.refreshData();
                    this.closeDataModal();
                    this.activeTab = 'dashboard';
                    this.notify('Data dipulihkan: ' + c.products + ' produk, ' + c.sales + ' transaksi');
                }
            });
        },

        // Detail transaksi (modal)
        get detailSale() { return this.sales.find(s => s.id === this.detailId) || null; },
        openDetail(s) {
            this.rememberFocus();
            this.detailId = s.id;
            this.showDetailModal = true;
            this.focusFirst('dlg-detail');
        },
        closeDetail() {
            this.showDetailModal = false;
            this.restoreFocus();
        },
        editFromDetail() {
            const s = this.detailSale;
            if (!s) return;
            this.showDetailModal = false;
            this._lastFocus = null;
            this.openSaleModal(s);
        },
        deleteFromDetail() {
            const s = this.detailSale;
            if (s) this.deleteSale(s);
        },
        exportHistory() {
            if (!this.histList.length) { this.notify('Tidak ada data untuk diekspor', 'error'); return; }
            DB.exportSalesCSV(this.histList);
        },

        // =====================================================================
        // MODAL PILIHAN (pengganti <select>) & KALENDER (pengganti input tanggal/bulan)
        // =====================================================================
        openSelectPicker(o) {
            this._pickFocus = o.trigger || document.activeElement;
            this.picker = { ...blankPicker(), show: true, kind: 'select', title: o.title || 'Pilih', options: o.options, value: o.value, apply: o.apply };
            setTimeout(() => {
                const root = document.getElementById('dlg-picker');
                const t = root && (root.querySelector('[data-pick-selected]') || root.querySelector('input[type=search]') || root.querySelector('[data-pick-opt]'));
                if (t) { t.focus(); if (t.scrollIntoView) t.scrollIntoView({ block: 'center' }); }
            }, 80);
        },
        get pickerOptions() {
            const q = this.picker.search.trim().toLowerCase();
            return this.picker.options.filter(o => !q || o.label.toLowerCase().includes(q));
        },
        pickOption(o) {
            if (o.disabled) return;
            const ap = this.picker.apply;
            this.closePicker();
            if (ap) ap(o.value);
        },
        closePicker() {
            this.picker.show = false;
            const f = this._pickFocus; this._pickFocus = null;
            if (f && typeof f.focus === 'function') setTimeout(() => f.focus(), 0);
        },
        openDatePicker(o) {
            this._pickFocus = o.trigger || document.activeElement;
            const now = new Date();
            const base = o.kind === 'month' ? (/^\d{4}-\d{2}$/.test(o.value) ? o.value + '-01' : '') : o.value;
            const d = Team.parseDay(base) || now;
            this.picker = { ...blankPicker(), show: true, kind: o.kind, title: o.title || 'Pilih tanggal', value: o.value, min: o.min, max: o.max,
                clearable: !!o.clearable, y: d.getFullYear(), m: d.getMonth(), apply: o.apply };
            setTimeout(() => { const b = document.querySelector('#dlg-picker [data-pick-selected]') || document.querySelector('#dlg-picker [data-pick-today]'); if (b) b.focus(); }, 80);
        },
        get calTitle() { return this.picker.kind === 'month' ? String(this.picker.y) : Team.MONTHS_LONG[this.picker.m] + ' ' + this.picker.y; },
        calShift(n) {
            if (this.picker.kind === 'month') { this.picker.y += n; return; }
            const d = new Date(this.picker.y, this.picker.m + n, 1);
            this.picker.y = d.getFullYear(); this.picker.m = d.getMonth();
        },
        calYear(n) { this.picker.y += n; },
        get calCells() {
            const p = this.picker, today = Team.ymd(new Date());
            const off = (iso, len) => (p.min && iso.slice(0, len) < p.min.slice(0, len)) || (p.max && iso.slice(0, len) > p.max.slice(0, len));
            if (p.kind === 'month') {
                const out = [];
                for (let i = 0; i < 12; i++) {
                    const iso = p.y + '-' + Team.pad(i + 1);
                    out.push({ key: iso, label: Team.MONTHS[i], iso, dis: !!off(iso, 7), sel: p.value === iso, today: iso === today.slice(0, 7), out: false });
                }
                return out;
            }
            const first = new Date(p.y, p.m, 1), lead = (first.getDay() + 6) % 7;   // minggu mulai Senin
            const out = [];
            for (let i = 0; i < 42; i++) {
                const d = new Date(p.y, p.m, 1 - lead + i), iso = Team.ymd(d);
                out.push({ key: iso, label: d.getDate(), iso, dis: !!off(iso, 10), sel: p.value === iso, today: iso === today, out: d.getMonth() !== p.m });
            }
            return out;
        },
        pickCell(c) {
            if (c.dis) return;
            const ap = this.picker.apply;
            this.closePicker();
            if (ap) ap(c.iso);
        },
        pickToday() {
            const iso = this.picker.kind === 'month' ? Team.thisMonth() : Team.ymd(new Date());
            this.pickCell({ iso, dis: (this.picker.min && iso < this.picker.min.slice(0, iso.length)) || (this.picker.max && iso > this.picker.max.slice(0, iso.length)) });
        },
        pickClear() { const ap = this.picker.apply; this.closePicker(); if (ap) ap(''); },

        // =====================================================================
        // TIM INTANN: anggota (downline / dropship), penjualan per anggota, statistik
        // =====================================================================
        recomputeTeam() {
            const tgt = num(this.teamTarget) > 0 ? num(this.teamTarget) : 40;
            this.teamReport = Team.build(this.team, this.teamSales, { mode: this.teamMode, month: this.teamMonth, from: this.teamFrom, to: this.teamTo, cat: this.teamCat, target: tgt });
            this.renderTeamCharts(0);
        },
        renderTeamCharts(delay = 0) {
            clearTimeout(this._teamTimer);
            if (this.activeTab !== 'team' || this.teamSection !== 'stats') return;
            this._teamTimer = setTimeout(() => {
                const raw = x => (typeof Alpine !== 'undefined' && Alpine.raw) ? Alpine.raw(x) : x;
                const rep = raw(this.teamReport);
                const hasData = rep.totals.count > 0;
                if (!Charts.available() || this.teamChartTable || !hasData) { ['chart-team-rank', 'chart-team-trend'].forEach(id => Charts.clear(id)); return; }
                Charts.teamRank('chart-team-rank', rep.rows, rep.target);
                Charts.teamTrend('chart-team-trend', rep.trend);
            }, delay);
        },
        teamChartTable: false,
        get teamShowTables() { return this.teamChartTable || !Charts.available(); },
        toggleTeamTable() { this.teamChartTable = !this.teamChartTable; this.renderTeamCharts(0); },
        setTeamSection(s) { this.teamSection = s; },
        catLabel(c) { return c === 'dropship' ? 'Dropship' : 'Downline'; },
        get teamRangeLabel() { return this.teamReport.range.label; },
        // Rekap per anggota untuk daftar anggota (seluruh waktu)
        memberSummary(m) {
            const mine = this.teamSales.filter(s => s.member_id === m.id);
            return { count: mine.length, points: Math.round(mine.reduce((n, s) => n + (Number(s.points) || 0), 0) * 100) / 100 };
        },
        get teamMembersSorted() { return [...this.team].sort((a, b) => a.name.localeCompare(b.name, 'id')); },
        get teamSalesFiltered() {
            const q = this.teamSearch.trim().toLowerCase();
            return this.teamSales.filter(s => (this.teamMemberFilter === 'all' || s.member_id === this.teamMemberFilter) &&
                (!q || s.member_name.toLowerCase().includes(q) || s.items.some(i => String(i.product_name).toLowerCase().includes(q))))
                .sort((a, b) => new Date(b.date) - new Date(a.date));
        },
        catPoin(c) { return DB.catalogPoints(c); },
        fmtDay(iso) { return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }); },

        // ---- Anggota ----
        openMemberModal(m = null) {
            this.rememberFocus();
            this.editingMemberId = m ? m.id : null;
            this.newMember = m ? { name: m.name, category: m.category } : { name: '', category: 'downline' };
            this.modalError = '';
            this.showMemberModal = true;
            this.focusFirst('dlg-member');
        },
        closeMemberModal() { this.showMemberModal = false; this.modalError = ''; this.restoreFocus(); },
        submitMember() {
            const wasEditing = !!this.editingMemberId;
            const r = wasEditing ? DB.updateMember(this.editingMemberId, this.newMember) : DB.addMember(this.newMember);
            if (!r.ok) { this.setModalError(r.error); return; }
            this.closeMemberModal();
            this.refreshData();
            this.notify(wasEditing ? 'Anggota diperbarui' : 'Anggota ditambahkan');
        },
        deleteMember(m) {
            const n = this.memberSummary(m).count;
            this.ask({
                title: 'Hapus anggota?',
                message: `“${m.name}” dihapus dari tim${n ? ', beserta ' + n + ' catatan penjualannya' : ''}. Tindakan ini tidak bisa dibatalkan.`,
                confirmText: 'Hapus anggota',
                action: () => {
                    const r = DB.deleteMember(m.id);
                    if (!r.ok) { this.notify(r.error, 'error'); return; }
                    if (this.teamMemberFilter === m.id) this.teamMemberFilter = 'all';
                    this.refreshData();
                    this.notify('Anggota dihapus');
                }
            });
        },

        // ---- Penjualan tim ----
        get teamSaleAuto() {
            const cats = this.catalog;
            return Math.round(this.newTeamSale.items.reduce((n, i) => {
                const cat = cats.find(c => c.id === i.catalog_id);
                return n + (cat ? DB.catalogPoints(cat) * Math.max(0, Math.floor(num(i.qty))) : 0);
            }, 0) * 100) / 100;
        },
        get teamSalePoints() {
            const s = this.newTeamSale;
            return s.points_manual && String(s.points).trim() !== '' ? Math.max(0, num(s.points)) : this.teamSaleAuto;
        },
        get teamPointField() { return this.newTeamSale.points_manual ? this.newTeamSale.points : this.teamSaleAuto; },
        setTeamPointManual(v) { this.newTeamSale.points_manual = true; this.newTeamSale.points = v; },
        resetTeamPointAuto() { this.newTeamSale.points_manual = false; this.newTeamSale.points = ''; },
        teamItemPoints(i) {
            const cat = this.catalog.find(c => c.id === i.catalog_id);
            return cat ? Math.round(DB.catalogPoints(cat) * Math.max(0, Math.floor(num(i.qty))) * 100) / 100 : 0;
        },
        addTeamItemRow() { this.newTeamSale.items.push({ catalog_id: '', qty: 1 }); },
        removeTeamItemRow(i) { if (this.newTeamSale.items.length > 1) this.newTeamSale.items.splice(i, 1); },
        openTeamSaleModal(s = null, memberId = '') {
            if (!s && !this.team.length) { this.notify('Tambahkan anggota tim dulu', 'error'); this.teamSection = 'members'; return; }
            this.rememberFocus();
            this.editingTeamSaleId = s ? s.id : null;
            const today = Team.ymd(new Date());
            this.newTeamSale = s
                ? { date: Team.ymd(new Date(s.date)), member_id: s.member_id, items: s.items.map(i => ({ catalog_id: i.catalog_id, qty: i.qty })),
                    points: s.manual ? s.points : '', points_manual: !!s.manual, note: s.note || '' }
                : { date: today, member_id: memberId || (this.teamMemberFilter !== 'all' ? this.teamMemberFilter : ''), items: [{ catalog_id: '', qty: 1 }], points: '', points_manual: false, note: '' };
            this.modalError = '';
            this.showTeamSaleModal = true;
            this.focusFirst('dlg-teamsale');
        },
        closeTeamSaleModal() { this.showTeamSaleModal = false; this.modalError = ''; this.restoreFocus(); },
        submitTeamSale() {
            const wasEditing = !!this.editingTeamSaleId;
            const r = wasEditing ? DB.updateTeamSale(this.editingTeamSaleId, this.newTeamSale) : DB.addTeamSale(this.newTeamSale);
            if (!r.ok) { this.setModalError(r.error); return; }
            // pastikan data yang baru dicatat terlihat di statistik
            const d = this.newTeamSale.date;
            if (this.teamMode === 'month' && d && d.slice(0, 7) !== this.teamMonth) this.teamMonth = d.slice(0, 7);
            this.closeTeamSaleModal();
            this.refreshData();
            this.notify(wasEditing ? 'Penjualan tim diperbarui' : 'Penjualan tim dicatat');
        },
        deleteTeamSale(s) {
            this.ask({
                title: 'Hapus catatan penjualan?',
                message: `Penjualan ${s.member_name} (${this.fmtDay(s.date)}, ${this.fmtPoin(s.points)} poin) akan dihapus.`,
                confirmText: 'Hapus',
                action: () => {
                    const r = DB.deleteTeamSale(s.id);
                    if (!r.ok) { this.notify(r.error, 'error'); return; }
                    this.refreshData();
                    this.notify('Catatan dihapus');
                }
            });
        },
        exportTeamExcel() {
            try {
                if (!this.team.length && !this.teamSales.length) { this.notify('Belum ada data tim untuk diekspor', 'error'); return; }
                Backup.exportTeam(); this.notify(`Excel tim diunduh: ${this.team.length} anggota, ${this.teamSales.length} catatan`);
            }
            catch (e) { this.notify(this.errText(e), 'error'); }
        },

        // =====================================================================
        // TOMBOL TAMBAH MELAYANG (HP): aksi mengikuti tab yang aktif
        // =====================================================================
        get fab() {
            if (this.activeTab === 'team') return { stats: 'Penjualan', sales: 'Penjualan', members: 'Anggota' }[this.teamSection];
            return { products: 'Restok', catalog: 'Produk', purchases: 'Restok', sales: 'Catat' }[this.activeTab] || null;
        },
        fabAction() {
            if (this.activeTab === 'catalog') this.openCatalogModal();
            else if (this.activeTab === 'products' || this.activeTab === 'purchases') this.openPurchaseModal();
            else if (this.activeTab === 'sales') this.openSaleModal();
            else if (this.activeTab === 'team') { if (this.teamSection === 'members') this.openMemberModal(); else this.openTeamSaleModal(); }
        },

        exportProducts() { DB.exportProductsCSV(); },

        formatRupiah(n) {
            return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n || 0);
        },
        formatDate(iso) {
            return new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        }
    }));
});
