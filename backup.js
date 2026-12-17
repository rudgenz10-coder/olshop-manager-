// backup.js - Backup & restore data (JSON) dan ekspor laporan Excel (.xlsx).
// Bergantung pada: DB (database.js), Report (report.js), XLSX (xlsx.js).
const Backup = {
    VERSION: 1,
    LAST_KEY: 'olshop_last_backup',

    // ---------- Backup JSON ----------
    snapshot() {
        return {
            app: 'OlshopManager',
            version: this.VERSION,
            exported_at: new Date().toISOString(),
            data: { products: DB.getProducts(), purchases: DB.getPurchases(), sales: DB.getSales(), catalog: DB.getCatalog(), customers: DB.getCustomers(), processors: DB.getProcessors(), team: DB.getTeam(), team_sales: DB.getTeamSales() }
        };
    },
    stamp(d = new Date()) {
        const p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
    },
    // Unduh file backup & catat waktunya
    download() {
        const snap = this.snapshot();
        const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
        DB.downloadBlob(blob, `Berkah.Intann_Backup_${this.stamp()}.json`);
        try { localStorage.setItem(this.LAST_KEY, snap.exported_at); } catch (e) {}
        return snap;
    },
    lastBackup() {
        try { return localStorage.getItem(this.LAST_KEY); } catch (e) { return null; }
    },
    // Berapa hari sejak backup terakhir; null kalau belum pernah
    daysSince(now = new Date()) {
        const last = this.lastBackup();
        if (!last) return null;
        const t = new Date(last).getTime();
        return Number.isFinite(t) ? Math.floor((now.getTime() - t) / 86400000) : null;
    },

    // ---------- Restore ----------
    // Periksa isi file backup SEBELUM menyentuh data. Return { ok, error } atau { ok, data, counts, exported_at }.
    validate(text) {
        let obj;
        try { obj = JSON.parse(text); } catch (e) { return { ok: false, error: 'File bukan backup yang valid (isinya bukan JSON).' }; }
        if (!obj || obj.app !== 'OlshopManager' || !obj.data) return { ok: false, error: 'File ini bukan backup Berkah.Intann.' };
        if (!Number.isFinite(obj.version) || obj.version > this.VERSION) return { ok: false, error: 'Backup dibuat oleh versi aplikasi yang lebih baru. Perbarui aplikasi dulu.' };

        const { products, purchases, sales } = obj.data;
        const catalog = Array.isArray(obj.data.catalog) ? obj.data.catalog : []; // backup lama: tanpa katalog
        if (![products, purchases, sales].every(Array.isArray)) return { ok: false, error: 'Isi backup tidak lengkap (produk, restok, atau penjualan hilang).' };

        const num = v => typeof v === 'number' && Number.isFinite(v);
        const dupe = (arr, label) => {
            const seen = new Set();
            for (const r of arr) { if (seen.has(r.id)) return `${label} dengan ID ganda: ${r.id}.`; seen.add(r.id); }
            return null;
        };
        for (const k of catalog) {
            if (!k || typeof k.id !== 'string' || typeof k.name !== 'string' || !num(k.buy_price) || !num(k.sell_price) || !num(k.nasa_points))
                return { ok: false, error: `Data katalog rusak: ${k && k.id ? k.id : '(tanpa ID)'}.` };
        }
        for (const p of products) {
            if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || !num(p.base_price) || !num(p.sell_price) || !num(p.stock))
                return { ok: false, error: `Data produk rusak: ${p && p.id ? p.id : '(tanpa ID)'}.` };
        }
        for (const r of purchases) {
            if (!r || typeof r.id !== 'string' || !Array.isArray(r.items) || !num(r.shipping_cost) || !num(r.total_spend) ||
                !r.items.every(i => i && typeof i.product_id === 'string' && num(i.qty) && num(i.base_price) && num(i.effective_hpp)))
                return { ok: false, error: `Data restok rusak: ${r && r.id ? r.id : '(tanpa ID)'}.` };
        }
        for (const s of sales) {
            const ok = s && typeof s.id === 'string' && typeof s.channel === 'string' && VALID_STATUSES.includes(s.status) &&
                Array.isArray(s.items) && s.items.length > 0 &&
                s.items.every(i => i && typeof i.product_id === 'string' && num(i.qty) && num(i.sell_price) && num(i.hpp_unit)) &&
                s.summary && ['gross_revenue', 'total_hpp', 'total_expenses', 'net_profit'].every(k => num(s.summary[k])) &&
                s.expenses && ['packing_fee', 'platform_admin_fee', 'seller_shipping'].every(k => num(s.expenses[k])) &&
                !Number.isNaN(new Date(s.date).getTime());
            if (!ok) return { ok: false, error: `Data penjualan rusak: ${s && s.id ? s.id : '(tanpa ID)'}.` };
        }
        const team = Array.isArray(obj.data.team) ? obj.data.team : [];                 // backup lama: tanpa tim
        const teamSales = Array.isArray(obj.data.team_sales) ? obj.data.team_sales : [];
        for (const m of team) if (!m || typeof m.id !== 'string' || typeof m.name !== 'string' || !DB.TEAM_CATS.includes(m.category)) return { ok: false, error: `Data anggota tim rusak: ${m && m.id ? m.id : '(tanpa ID)'}.` };
        for (const s of teamSales) if (!s || typeof s.id !== 'string' || typeof s.member_id !== 'string' || !num(s.points) || !Array.isArray(s.items) || Number.isNaN(new Date(s.date).getTime())) return { ok: false, error: `Data penjualan tim rusak: ${s && s.id ? s.id : '(tanpa ID)'}.` };
        const d = dupe(team, 'Anggota tim') || dupe(teamSales, 'Penjualan tim') || dupe(catalog, 'Katalog') || dupe(products, 'Produk') || dupe(purchases, 'Restok') || dupe(sales, 'Penjualan');
        if (d) return { ok: false, error: d };

        return {
            ok: true, data: { products, purchases, sales, catalog,
                team, team_sales: teamSales, customers: Array.isArray(obj.data.customers) ? obj.data.customers : [], processors: Array.isArray(obj.data.processors) ? obj.data.processors : [] }, exported_at: obj.exported_at || null,
            counts: { products: products.length, purchases: purchases.length, sales: sales.length, catalog: catalog.length }
        };
    },
    // Ganti seluruh data dengan isi backup (satu paket: gagal = data lama utuh)
    restore(data) {
        const r = DB.tx(() => {
            DB.write('olshop_products', data.products);
            DB.write('olshop_purchases', data.purchases);
            DB.write('olshop_sales', data.sales);
            DB.write('olshop_catalog', data.catalog || []);
            DB.write('olshop_customers', data.customers || []);
            DB.write('olshop_processors', data.processors || []);
            DB.write('olshop_team', data.team || []);
            DB.write('olshop_team_sales', data.team_sales || []);
            return { ok: true };
        });
        if (r.ok) DB.syncCatalog(); // backup lama: tautkan produk ke katalog
        return r;
    },

    // ---------- Excel ----------
    // Data lama bisa kekurangan field: ratakan ke bentuk standar (angka aman, objek tidak kosong)
    n(v) { const x = Number(v); return Number.isFinite(x) ? x : 0; },
    safeSale(s) {
        const items = (Array.isArray(s.items) ? s.items : []).map(i => ({
            product_name: String((i && i.product_name) || (i && i.product_id) || '-'),
            qty: this.n(i && i.qty), sell_price: this.n(i && i.sell_price), hpp_unit: this.n(i && i.hpp_unit)
        }));
        const ex = s.expenses || {}, sm = s.summary || {};
        const expenses = { packing_fee: this.n(ex.packing_fee), platform_admin_fee: this.n(ex.platform_admin_fee), seller_shipping: this.n(ex.seller_shipping), other_cost: this.n(ex.other_cost), pac_commission: this.n(ex.pac_commission) };
        const gross = 'gross_revenue' in sm ? this.n(sm.gross_revenue) : items.reduce((t, i) => t + i.qty * i.sell_price, 0);
        const hpp = 'total_hpp' in sm ? this.n(sm.total_hpp) : items.reduce((t, i) => t + i.qty * i.hpp_unit, 0);
        const exp = 'total_expenses' in sm ? this.n(sm.total_expenses) : expenses.packing_fee + expenses.platform_admin_fee + expenses.seller_shipping + expenses.other_cost + expenses.pac_commission;
        return {
            id: String(s.id || ''), date: s.date || null, completed_at: s.completed_at || null,
            customer: s.customer || {}, payment_method: String(s.payment_method || ''), tracking_no: String(s.tracking_no || ''), processed_by: String(s.processed_by || ''),
            free_product: String(s.free_product || ''), other_cost_note: String(s.other_cost_note || ''), social: String(s.social || ''), testimonial: !!s.testimonial,
            nasa: this.n(s.nasa && s.nasa.total), stock_mode: s.stock_mode === 'none' ? 'Tidak potong stok' : (s.stock_mode ? 'Potong stok' : ''),
            channel: String(s.channel || '-'), status: String(s.status || '-'), items, expenses,
            summary: { gross_revenue: gross, total_hpp: hpp, total_expenses: exp, net_profit: 'net_profit' in sm ? this.n(sm.net_profit) : gross - hpp - exp }
        };
    },
    // Tanggal aman: kosong / tidak valid -> teks kosong
    when(iso) {
        if (!iso) return '';
        const t = new Date(iso);
        return Number.isNaN(t.getTime()) ? '' : DB.fmtDate(iso);
    },
    salesSheets(list) {
        const when = iso => this.when(iso);
        list = list.map(s => this.safeSale(s));
        const sales = {
            name: 'Penjualan',
            widths: [20, 17, 17, 14, 12, 22, 16, 30, 16, 20, 18, 44, 24, 15, 15, 12, 14, 14, 14, 16, 15, 15, 10, 22, 22, 12, 18],
            cols: [{ h: 'ID Transaksi' }, { h: 'Dicatat' }, { h: 'Selesai' }, { h: 'Channel' }, { h: 'Status' },
                { h: 'Pemesan' }, { h: 'No. HP' }, { h: 'Alamat' }, { h: 'Pembayaran' }, { h: 'No. Resi' }, { h: 'Diproses oleh' }, { h: 'Item' }, { h: 'Free / bonus' },
                { h: 'Omset', t: 'money' }, { h: 'HPP', t: 'money' }, { h: 'Packing', t: 'money' }, { h: 'Admin marketplace', t: 'money' },
                { h: 'Perantara (ongkir)', t: 'money' }, { h: 'Komisi PAC', t: 'money' }, { h: 'Biaya lainnya', t: 'money' }, { h: 'Total biaya', t: 'money' }, { h: 'Laba bersih', t: 'money' },
                { h: 'Testi' }, { h: 'Sosmed' }, { h: 'Rincian biaya lainnya' }, { h: 'Total Poin NASA' }, { h: 'Pengambilan stok' }],
            rows: list.map(s => [s.id, when(s.date), when(s.completed_at), s.channel, s.status,
                String(s.customer.name || ''), String(s.customer.phone || ''), String(s.customer.address || ''), s.payment_method, s.tracking_no, s.processed_by,
                s.items.map(i => i.product_name + ' x' + i.qty).join(', '), s.free_product,
                s.summary.gross_revenue, s.summary.total_hpp, s.expenses.packing_fee, s.expenses.platform_admin_fee,
                s.expenses.seller_shipping, s.expenses.pac_commission, s.expenses.other_cost, s.summary.total_expenses, s.summary.net_profit,
                s.testimonial ? 'Ya' : 'Tidak', s.social, s.other_cost_note, s.nasa, s.stock_mode])
        };
        const items = {
            name: 'Item Penjualan',
            widths: [20, 17, 14, 12, 30, 8, 15, 15, 16, 16],
            cols: [{ h: 'ID Transaksi' }, { h: 'Dicatat' }, { h: 'Channel' }, { h: 'Status' }, { h: 'Produk' }, { h: 'Qty' },
                { h: 'Harga jual / pcs', t: 'money' }, { h: 'HPP / pcs', t: 'money' }, { h: 'Subtotal', t: 'money' }, { h: 'Laba kotor item', t: 'money' }],
            rows: list.flatMap(s => s.items.map(i => [s.id, when(s.date), s.channel, s.status, i.product_name, i.qty,
                i.sell_price, i.hpp_unit, i.qty * i.sell_price, i.qty * (i.sell_price - i.hpp_unit)]))
        };
        return [sales, items];
    },
    productSheet(products) {
        return {
            name: 'Produk',
            widths: [14, 30, 18, 15, 15, 15, 8, 16],
            cols: [{ h: 'ID' }, { h: 'Nama produk' }, { h: 'Kategori' }, { h: 'HPP', t: 'money' }, { h: 'Harga jual', t: 'money' },
                { h: 'Margin / pcs', t: 'money' }, { h: 'Stok' }, { h: 'Nilai stok', t: 'money' }],
            rows: products.map(p => [String(p.id || ''), String(p.name || ''), String(p.category || ''), this.n(p.base_price), this.n(p.sell_price), this.n(p.sell_price) - this.n(p.base_price), this.n(p.stock), this.n(p.base_price) * this.n(p.stock)])
        };
    },
    catalogSheet(catalog) {
        const u = x => (x === 'box' ? 'Box' : 'Pcs');
        return {
            name: 'Katalog',
            widths: [14, 30, 15, 9, 15, 9, 12, 9, 12],
            cols: [{ h: 'ID' }, { h: 'Nama produk' }, { h: 'Harga beli', t: 'money' }, { h: 'Per' }, { h: 'Harga jual', t: 'money' }, { h: 'Per' },
                { h: 'Poin NASA', t: 'money' }, { h: 'Per' }, { h: 'Isi per box (pcs)' }],
            rows: catalog.map(c => [String(c.id || ''), String(c.name || ''), this.n(c.buy_price), u(c.buy_unit), this.n(c.sell_price), u(c.sell_unit),
                this.n(c.nasa_points), u(c.nasa_unit), this.n(c.pcs_per_box)])
        };
    },
    teamSheets(team, tsales) {
        const lab = c => (c === 'dropship' ? 'Dropship' : 'Downline');
        const when = iso => this.when(iso);
        return [{
            name: 'Tim Intann',
            widths: [14, 28, 12, 10, 12, 12],
            cols: [{ h: 'ID' }, { h: 'Nama' }, { h: 'Kategori' }, { h: 'Transaksi' }, { h: 'Total qty' }, { h: 'Total poin' }],
            rows: team.map(m => {
                const mine = tsales.filter(s => s.member_id === m.id);
                return [String(m.id || ''), String(m.name || ''), lab(m.category), mine.length,
                    mine.reduce((t, s) => t + (Array.isArray(s.items) ? s.items.reduce((q, i) => q + this.n(i && i.qty), 0) : 0), 0),
                    mine.reduce((t, s) => t + this.n(s.points), 0)];
            })
        }, {
            name: 'Penjualan Tim',
            widths: [14, 17, 26, 12, 46, 12, 12, 10, 30],
            cols: [{ h: 'ID' }, { h: 'Tanggal' }, { h: 'Anggota' }, { h: 'Kategori' }, { h: 'Produk' }, { h: 'Poin otomatis' }, { h: 'Poin' }, { h: 'Manual' }, { h: 'Catatan' }],
            rows: tsales.map(s => [String(s.id || ''), when(s.date), String(s.member_name || ''), lab(s.member_cat),
                (Array.isArray(s.items) ? s.items : []).map(i => String((i && i.product_name) || '-') + ' x' + this.n(i && i.qty)).join(', '),
                this.n(s.points_auto), this.n(s.points), s.manual ? 'Ya' : 'Tidak', String(s.note || '')])
        }];
    },
    purchaseSheet(purchases) {
        return {
            name: 'Restok',
            widths: [20, 17, 22, 12, 30, 8, 16, 16, 18, 16, 16, 28],
            cols: [{ h: 'ID Restok' }, { h: 'Tanggal' }, { h: 'Sumber / penitip' }, { h: 'Titipan' }, { h: 'Produk' }, { h: 'Qty (pcs)' }, { h: 'Harga beli / pcs', t: 'money' },
                { h: 'Packing + ongkir', t: 'money' }, { h: 'HPP efektif / pcs', t: 'money' }, { h: 'Total item', t: 'money' }, { h: 'Packing', t: 'money' }, { h: 'Catatan' }],
            rows: purchases.flatMap(r => (Array.isArray(r.items) ? r.items : []).map(i => [String(r.id || ''), this.when(r.date), String(r.supplier || ''),
                r.consigned ? 'Ya' : 'Tidak', String(i.product_name || i.product_id || '-'), this.n(i.qty), this.n(i.base_price), this.n(i.allocated_shipping),
                this.n(i.effective_hpp), this.n(i.qty) * this.n(i.base_price) + this.n(i.allocated_shipping), this.n(r.packing_cost), String(r.note || '')]))
        };
    },
    summarySheet(products, sales, purchases) {
        sales = sales.map(s => this.safeSale(s));
        const m = Report.metrics(sales);
        const active = sales.filter(s => s.channel !== 'Offline' && ['Pending', 'Dibayar', 'Dikirim'].includes(s.status)).length;
        const L = 3, M = 5; // gaya: tebal, uang tebal
        const row = (label, value, money) => ({ cells: [label, value], styles: [0, money ? 2 : 0] });
        return {
            name: 'Ringkasan',
            widths: [34, 22],
            cols: [],
            rows: [
                { cells: ['Berkah.Intann: Laporan Data'], styles: [4] },
                { cells: ['Dibuat ' + DB.fmtDate(new Date().toISOString())], styles: [0] },
                { cells: [''], styles: [0] },
                { cells: ['Penjualan selesai (semua waktu)'], styles: [L] },
                row('Jumlah transaksi selesai', m.count),
                row('Omset', m.revenue, true),
                row('Modal barang (HPP)', m.hpp, true),
                row('Laba kotor', m.grossProfit, true),
                row('Biaya operasional', m.expenses, true),
                { cells: ['Laba bersih', m.netProfit], styles: [L, M] },
                row('Margin laba bersih (%)', Math.round(m.netMargin * 10) / 10),
                { cells: [''], styles: [0] },
                { cells: ['Lainnya'], styles: [L] },
                row('Pesanan online aktif', active),
                row('Pesanan dibatalkan', m.cancelled),
                row('Jumlah produk', products.length),
                row('Nilai stok (HPP x stok)', products.reduce((s, p) => s + this.n(p.base_price) * this.n(p.stock), 0), true),
                row('Catatan restok', purchases.length),
                { cells: [''], styles: [0] },
                { cells: ['Catatan: omset dan laba hanya menghitung transaksi berstatus Selesai.'], styles: [0] }
            ]
        };
    },

    // Pastikan file pendukung sudah dimuat (kalau tidak, beri pesan yang jelas)
    ready() {
        const missing = [['XLSX', 'xlsx.js'], ['Report', 'report.js'], ['DB', 'database.js']].filter(([g]) => {
            try { return typeof eval(g) === 'undefined'; } catch (e) { return true; }
        }).map(([, f]) => f);
        if (missing.length) throw new Error('File ' + missing.join(', ') + ' belum termuat. Pastikan semua file ada satu folder dengan index.html.');
    },

    // Workbook lengkap: semua data
    // Jumlah data yang ada (untuk memastikan ekspor tidak kosong)
    counts() {
        return { sales: DB.getSales().length, products: DB.getProducts().length, purchases: DB.getPurchases().length, team: DB.getTeam().length, teamSales: DB.getTeamSales().length };
    },
    exportAll() {
        this.ready();
        const n = this.counts();
        if (!n.sales && !n.purchases && !n.team && !n.teamSales)
            throw new Error('Belum ada transaksi, restok, atau data tim di browser ini. Data aplikasi tersimpan per browser/alamat file: kalau Anda biasa mencatat di tempat lain, buka aplikasi di sana atau pulihkan dari file backup JSON.');
        const products = DB.getProducts(), purchases = DB.getPurchases(), sales = DB.getSales();
        const sheets = [this.summarySheet(products, sales, purchases), ...this.salesSheets(sales), this.productSheet(products), this.catalogSheet(DB.getCatalog()), this.purchaseSheet(purchases), ...this.teamSheets(DB.getTeam(), DB.getTeamSales())];
        XLSX.download(sheets, `Berkah.Intann_Laporan_${this.stamp().slice(0, 10)}.xlsx`);
        return sheets;
    },
    exportTeam() {
        this.ready();
        const sheets = this.teamSheets(DB.getTeam(), DB.getTeamSales());
        XLSX.download(sheets, `Berkah.Intann_Tim_${this.stamp().slice(0, 10)}.xlsx`);
        return sheets;
    },
    // Hanya daftar penjualan tertentu (mis. hasil filter Riwayat)
    exportSales(list, label = 'Riwayat') {
        this.ready();
        const sheets = this.salesSheets(list);
        XLSX.download(sheets, `Berkah.Intann_${label}_${this.stamp().slice(0, 10)}.xlsx`);
        return sheets;
    }
};
