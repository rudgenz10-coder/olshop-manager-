// database.js - LocalStorage Database & Business Logic
// Semua fungsi tulis memvalidasi dulu, baru mengubah data, lalu mengembalikan
// { ok: true } atau { ok: false, error: '...' }. Operasi tulis dibungkus tx():
// kalau penyimpanan gagal, semua data dikembalikan ke kondisi semula.

// Alur pesanan online: Pending -> Dibayar -> Dikirim -> Selesai (atau Batal).
// Transaksi Offline tidak punya status pesanan: langsung dianggap Selesai.
const VALID_STATUSES = ['Pending', 'Dibayar', 'Dikirim', 'Selesai', 'Batal'];
// Stok berkurang begitu pesanan dibayar (barang sudah terjual / dipesan pembeli)
const STOCK_OUT_STATUSES = ['Dibayar', 'Dikirim', 'Selesai'];
const STORAGE_KEYS = ['olshop_products', 'olshop_purchases', 'olshop_sales', 'olshop_catalog', 'olshop_customers', 'olshop_processors', 'olshop_team', 'olshop_team_sales'];
// Aturan stok untuk form pesanan: false = pesanan baru ditolak kalau stok produk tidak cukup (termasuk stok 0).
// Ubah ke true kalau pesanan boleh dicatat walau stok kosong (pre-order).

const DB = {
    // ---------- HELPER ----------

    // Ubah apa pun jadi angka aman (kosong / teks / NaN -> 0)
    num(v) {
        const n = Number(v);
        return Number.isFinite(n) ? n : 0;
    },

    // ID unik
    uid(prefix) {
        const rand = (window.crypto && crypto.randomUUID)
            ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
            : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        return prefix + '-' + rand.toUpperCase();
    },

    // Baca array dari localStorage. Kalau data korup, salin dulu ke *_corrupt_backup.
    read(key) {
        const raw = localStorage.getItem(key);
        if (raw === null) return [];
        try {
            const data = JSON.parse(raw);
            if (Array.isArray(data)) return data;
            throw new Error('bukan array');
        } catch (e) {
            try { localStorage.setItem(key + '_corrupt_backup', raw); } catch (err) {}
            return [];
        }
    },
    write(key, data) {
        localStorage.setItem(key, JSON.stringify(data));
    },
    fail(error) {
        return { ok: false, error };
    },

    // Jalankan operasi tulis sebagai satu paket (rollback kalau gagal menyimpan)
    tx(fn) {
        const snap = STORAGE_KEYS.map(k => localStorage.getItem(k));
        try {
            return fn();
        } catch (e) {
            STORAGE_KEYS.forEach((k, i) => {
                try {
                    if (snap[i] === null) localStorage.removeItem(k);
                    else localStorage.setItem(k, snap[i]);
                } catch (err) {}
            });
            return this.fail('Gagal menyimpan: penyimpanan browser penuh atau diblokir. Data tidak berubah.');
        }
    },

    // Jumlahkan qty per produk (kalau produk yang sama muncul di beberapa baris)
    sumByProduct(items) {
        const map = {};
        items.forEach(i => { map[i.product_id] = (map[i.product_id] || 0) + i.qty; });
        return map;
    },
    // Cek stok cukup. Return teks error, atau null kalau aman.
    checkStock(products, qtyMap) {
        for (const id in qtyMap) {
            const prod = products.find(p => p.id === id);
            if (prod && prod.stock < qtyMap[id]) {
                return `Stok "${prod.name}" tidak cukup (sisa ${prod.stock}, diminta ${qtyMap[id]}).`;
            }
        }
        return null;
    },
    // Kembalikan stok dari item-item sebuah transaksi (di memori, belum disimpan)
    // Item baru mencatat `stock_taken` (jumlah yang benar-benar dipotong); transaksi lama = qty penuh.
    restoreStock(products, items) {
        const qtyMap = {};
        items.forEach(i => { qtyMap[i.product_id] = (qtyMap[i.product_id] || 0) + (i.stock_taken !== undefined ? i.stock_taken : i.qty); });
        for (const id in qtyMap) {
            const prod = products.find(p => p.id === id);
            if (prod) prod.stock += qtyMap[id];
        }
    },

    init() {
        if (!localStorage.getItem('olshop_products')) {
            this.write('olshop_products', [
                { id: 'PRD-001', name: 'Kemeja Flanel Casual', category: 'Pakaian', base_price: 65000, sell_price: 115000, stock: 15 },
                { id: 'PRD-002', name: 'Celana Chino Panjang', category: 'Pakaian', base_price: 90000, sell_price: 155000, stock: 10 }
            ]);
        }
        if (!localStorage.getItem('olshop_purchases')) this.write('olshop_purchases', []);
        if (!localStorage.getItem('olshop_sales')) this.write('olshop_sales', []);
        if (!localStorage.getItem('olshop_catalog')) this.write('olshop_catalog', []);
        if (!localStorage.getItem('olshop_customers')) this.write('olshop_customers', []);
        if (!localStorage.getItem('olshop_processors')) this.write('olshop_processors', []);
        if (!localStorage.getItem('olshop_team')) this.write('olshop_team', []);
        if (!localStorage.getItem('olshop_team_sales')) this.write('olshop_team_sales', []);
        this.syncCatalog();
    },

    // ---------- KATALOG (Master Produk) ----------
    // Catatan harga per produk: harga beli, harga jual, poin NASA; masing-masing per Pcs atau per Box.
    // Produk lama (tanpa catalog_id) otomatis dibuatkan catatan katalog & ditautkan. Aman dipanggil berulang.
    getCatalog() { return this.read('olshop_catalog'); },
    saveCatalog(list) { this.write('olshop_catalog', list); },
    syncCatalog() {
        try {
            const products = this.getProducts(), catalog = this.getCatalog();
            let changed = false;
            for (const p of products) {
                if (p.catalog_id) continue;
                const same = catalog.find(c => c.name.trim().toLowerCase() === String(p.name).trim().toLowerCase());
                if (same) p.catalog_id = same.id;
                else {
                    const c = { id: this.uid('KAT'), name: p.name, buy_price: p.base_price, buy_unit: 'pcs', sell_price: p.sell_price, sell_unit: 'pcs',
                        nasa_points: 0, nasa_unit: 'pcs', pcs_per_box: 1, created: new Date().toISOString() };
                    catalog.push(c); p.catalog_id = c.id;
                }
                changed = true;
            }
            if (changed) { this.saveCatalog(catalog); this.saveProducts(products); }
        } catch (e) { /* penyimpanan penuh: lewati, data lama tetap utuh */ }
    },
    UNITS: ['pcs', 'box'],
    // Harga/poin per Pcs dari nilai per Pcs atau per Box
    perPcs(value, unit, perBox) {
        const v = this.num(value);
        return unit === 'box' ? v / Math.max(1, Math.floor(this.num(perBox)) || 1) : v;
    },
    // Validasi & bersihkan input katalog. Return { error } atau { value }.
    cleanCatalog(c, list, selfId = null) {
        const name = String(c.name || '').trim();
        if (!name) return { error: 'Nama produk wajib diisi!' };
        if (list.some(x => x.id !== selfId && x.name.trim().toLowerCase() === name.toLowerCase())) return { error: `Produk "${name}" sudah ada di katalog.` };
        const buy = this.num(c.buy_price), sell = this.num(c.sell_price), nasa = this.num(c.nasa_points);
        if (buy < 0) return { error: 'Harga beli tidak boleh negatif.' };
        if (sell <= 0) return { error: 'Harga jual harus lebih dari 0.' };
        if (nasa < 0) return { error: 'Poin NASA tidak boleh negatif.' };
        const units = ['buy_unit', 'sell_unit', 'nasa_unit'].map(k => this.UNITS.includes(c[k]) ? c[k] : 'pcs');
        const perBox = Math.floor(this.num(c.pcs_per_box)) || 1;
        if (units.includes('box') && perBox < 2) return { error: 'Isi per box minimal 2 pcs (dipakai untuk menghitung harga per pcs).' };
        return { value: { name, buy_price: buy, buy_unit: units[0], sell_price: sell, sell_unit: units[1], nasa_points: nasa, nasa_unit: units[2],
            pcs_per_box: units.includes('box') ? perBox : 1 } };
    },
    addCatalog(data) {
        return this.tx(() => {
            const list = this.getCatalog();
            const c = this.cleanCatalog(data, list);
            if (c.error) return this.fail(c.error);
            list.push({ id: this.uid('KAT'), ...c.value, created: new Date().toISOString() });
            this.saveCatalog(list);
            return { ok: true };
        });
    },
    // Ubah katalog. Nama & harga jual produk yang tertaut ikut diperbarui (HPP & stok tidak berubah).
    updateCatalog(id, data) {
        return this.tx(() => {
            const list = this.getCatalog();
            const item = list.find(x => x.id === id);
            if (!item) return this.fail('Catatan produk tidak ditemukan.');
            const c = this.cleanCatalog(data, list, id);
            if (c.error) return this.fail(c.error);
            Object.assign(item, c.value);
            this.saveCatalog(list);
            const products = this.getProducts();
            products.filter(p => p.catalog_id === id).forEach(p => {
                p.name = item.name;
                p.sell_price = Math.round(this.perPcs(item.sell_price, item.sell_unit, item.pcs_per_box));
            });
            this.saveProducts(products);
            return { ok: true };
        });
    },
    // Hapus catatan katalog. Produk, stok, dan riwayat tetap ada.
    deleteCatalog(id) {
        return this.tx(() => {
            const list = this.getCatalog();
            if (!list.some(x => x.id === id)) return this.fail('Catatan produk tidak ditemukan.');
            this.saveCatalog(list.filter(x => x.id !== id));
            return { ok: true };
        });
    },

    // ---------- PRODUK ----------
    getProducts() { return this.read('olshop_products'); },
    saveProducts(products) { this.write('olshop_products', products); },

    // Validasi & bersihkan input produk. Return { error } atau { value }.
    cleanProduct(p) {
        const name = String(p.name || '').trim();
        const sell = this.num(p.sell_price);
        const base = this.num(p.base_price);
        const stock = Math.floor(this.num(p.stock));
        if (!name) return { error: 'Nama produk wajib diisi!' };
        if (sell <= 0) return { error: 'Harga jual harus lebih dari 0.' };
        if (base < 0) return { error: 'Harga modal tidak boleh negatif.' };
        if (stock < 0) return { error: 'Stok tidak boleh negatif.' };
        return { value: { name, category: String(p.category || '').trim() || 'Umum', base_price: base, sell_price: sell, stock } };
    },

    addProduct(product) {
        return this.tx(() => {
            const c = this.cleanProduct(product);
            if (c.error) return this.fail(c.error);
            const products = this.getProducts();
            products.push({ id: this.uid('PRD'), ...c.value });
            this.saveProducts(products);
            return { ok: true };
        });
    },

    // Edit produk. Mengubah stok di sini = koreksi stok manual.
    // HPP baru hanya berlaku untuk penjualan berikutnya (riwayat memakai snapshot).
    updateProduct(id, product) {
        return this.tx(() => {
            const c = this.cleanProduct(product);
            if (c.error) return this.fail(c.error);
            const products = this.getProducts();
            const prod = products.find(p => p.id === id);
            if (!prod) return this.fail('Produk tidak ditemukan.');
            Object.assign(prod, c.value);
            this.saveProducts(products);
            return { ok: true };
        });
    },

    // Hapus produk. Riwayat tetap aman karena transaksi menyimpan nama produk sendiri.
    deleteProduct(id) {
        return this.tx(() => {
            const products = this.getProducts();
            if (!products.some(p => p.id === id)) return this.fail('Produk tidak ditemukan.');
            this.saveProducts(products.filter(p => p.id !== id));
            return { ok: true };
        });
    },

    // ---------- RESTOK ----------
    getPurchases() { return this.read('olshop_purchases'); },

    // Validasi data restok lalu TERAPKAN ke array `products` (di memori): stok bertambah dan
    // HPP dihitung ulang. Return { error } atau { items, shipping, supplier, total }.
    applyPurchase(products, data) {
        const rawItems = data.items || [];
        if (rawItems.length === 0) return { error: 'Pilih minimal 1 produk untuk restok!' };

        const shipping = this.num(data.shipping_cost);
        if (shipping < 0) return { error: 'Ongkir tidak boleh negatif.' };

        // 1) Validasi semua baris SEBELUM mengubah data
        const items = [];
        for (const raw of rawItems) {
            const prod = products.find(p => p.id === raw.product_id);
            const qty = Math.floor(this.num(raw.qty));
            const price = this.num(raw.base_price);
            if (!prod) return { error: 'Ada baris yang belum memilih produk.' };
            if (qty < 1) return { error: `Qty "${prod.name}" minimal 1.` };
            if (price < 0) return { error: `Harga beli "${prod.name}" tidak boleh negatif.` };
            items.push({ prod, qty, price });
        }

        // 2) Ongkir dibagi rata per pcs
        const totalQty = items.reduce((s, i) => s + i.qty, 0);
        const shippingPerUnit = shipping / totalQty;

        // 3) HPP rata-rata tertimbang
        const processed = items.map(({ prod, qty, price }) => {
            const effectiveHpp = price + shippingPerUnit;
            const newStock = prod.stock + qty;
            prod.base_price = Math.round((prod.stock * prod.base_price + qty * effectiveHpp) / newStock);
            prod.stock = newStock;
            return {
                product_id: prod.id,
                product_name: prod.name,
                qty,
                base_price: price,
                allocated_shipping: Math.round(shippingPerUnit * qty),
                effective_hpp: Math.round(effectiveHpp)
            };
        });
        return {
            items: processed,
            shipping,
            supplier: String(data.supplier || '').trim() || 'Supplier Umum',
            total: items.reduce((s, i) => s + i.price * i.qty, 0) + shipping
        };
    },

    // Batalkan efek satu restok pada `products` (di memori): stok dikurangi, HPP dikembalikan
    // dengan membalik rumus rata-rata tertimbang (perkiraan kalau sudah ada restok/penjualan
    // sesudahnya; snapshot HPP di transaksi lama tidak berubah). Return teks error atau null.
    reversePurchase(products, purchase) {
        for (const it of purchase.items) {
            const prod = products.find(p => p.id === it.product_id);
            if (!prod) continue; // produk sudah dihapus: tidak ada yang perlu dikembalikan
            if (prod.stock < it.qty) {
                return `Stok "${prod.name}" tinggal ${prod.stock}, kurang dari ${it.qty} pcs dari restok ini (sebagian sudah terjual). Restok tidak bisa diubah/dihapus.`;
            }
            const rest = prod.stock - it.qty;
            if (rest > 0) {
                const hpp = Math.round((prod.stock * prod.base_price - it.qty * it.effective_hpp) / rest);
                if (Number.isFinite(hpp) && hpp >= 0) prod.base_price = hpp;
            }
            prod.stock = rest;
        }
        return null;
    },

    // Validasi input form restok. Return { error } atau { value: {cat, pcs, ...} }.
    cleanRestock(data, catalog) {
        const cat = catalog.find(c => c.id === data.catalog_id);
        if (!cat) return { error: 'Pilih produk yang akan direstok.' };
        const consigned = !!data.consigned;
        const consignor = String(data.consignor || '').trim();
        if (consigned && !consignor) return { error: 'Isi nama penitip.' };
        const qty = Math.floor(this.num(data.qty));
        if (qty < 1) return { error: 'Jumlah stok minimal 1.' };
        const unit = data.unit === 'box' ? 'box' : 'pcs';
        if (unit === 'box' && cat.pcs_per_box < 2) return { error: 'Produk ini belum punya isi per box. Atur di Katalog.' };
        const packing = this.num(data.packing_cost), shipping = this.num(data.shipping_cost);
        if (packing < 0 || shipping < 0) return { error: 'Biaya packing dan ongkir tidak boleh negatif.' };
        return { value: { cat, consigned, consignor: consigned ? consignor : '', qty, unit, pcs: unit === 'box' ? qty * cat.pcs_per_box : qty,
            packing, shipping, note: String(data.note || '').trim() } };
    },
    // Terapkan restok ke `products` (memori): produk dibuat otomatis kalau belum ada. Return { error } atau { record }.
    applyRestock(products, v) {
        const { cat } = v;
        let prod = products.find(p => p.catalog_id === cat.id) || products.find(p => p.name.trim().toLowerCase() === cat.name.trim().toLowerCase());
        const sell = Math.round(this.perPcs(cat.sell_price, cat.sell_unit, cat.pcs_per_box));
        if (!prod) {
            prod = { id: this.uid('PRD'), name: cat.name, category: 'Umum', base_price: 0, sell_price: sell, stock: 0, catalog_id: cat.id };
            products.push(prod);
        }
        prod.catalog_id = cat.id; prod.name = cat.name; prod.sell_price = sell;
        const r = this.applyPurchase(products, {
            items: [{ product_id: prod.id, qty: v.pcs, base_price: Math.round(this.perPcs(cat.buy_price, cat.buy_unit, cat.pcs_per_box)) }],
            shipping_cost: v.packing + v.shipping
        });
        if (r.error) return { error: r.error };
        return { record: {
            supplier: v.consigned ? v.consignor : 'Stok sendiri',
            shipping_cost: v.shipping, packing_cost: v.packing, items: r.items, total_spend: r.total,
            catalog_id: cat.id, unit: v.unit, qty_input: v.qty, consigned: v.consigned, consignor: v.consignor, note: v.note
        } };
    },

    addPurchase(data) {
        return this.tx(() => {
            const v = this.cleanRestock(data, this.getCatalog());
            if (v.error) return this.fail(v.error);
            const products = this.getProducts();
            const r = this.applyRestock(products, v.value);
            if (r.error) return this.fail(r.error);
            this.saveProducts(products);
            const purchases = this.getPurchases();
            purchases.unshift({ id: this.uid('RESTOK'), date: new Date().toISOString(), ...r.record });
            this.write('olshop_purchases', purchases);
            return { ok: true };
        });
    },

    // Ubah restok: efek lama dibatalkan, lalu data baru diterapkan (ID & tanggal tetap)
    updatePurchase(id, data) {
        return this.tx(() => {
            const purchases = this.getPurchases();
            const idx = purchases.findIndex(r => r.id === id);
            if (idx < 0) return this.fail('Catatan restok tidak ditemukan.');
            const old = purchases[idx];
            if (!old.catalog_id) return this.fail('Restok lama (format sebelumnya) tidak bisa diedit. Hapus lalu catat ulang.');

            const v = this.cleanRestock(data, this.getCatalog());
            if (v.error) return this.fail(v.error);
            const products = this.getProducts();
            const err = this.reversePurchase(products, old);
            if (err) return this.fail(err);
            const r = this.applyRestock(products, v.value);
            if (r.error) return this.fail(r.error);

            this.saveProducts(products);
            purchases[idx] = { id: old.id, date: old.date, ...r.record };
            this.write('olshop_purchases', purchases);
            return { ok: true };
        });
    },

    // Hapus restok: stok dikurangi & HPP dikembalikan (ditolak kalau stok sudah terjual sebagian)
    deletePurchase(id) {
        return this.tx(() => {
            const purchases = this.getPurchases();
            const idx = purchases.findIndex(r => r.id === id);
            if (idx < 0) return this.fail('Catatan restok tidak ditemukan.');

            const products = this.getProducts();
            const err = this.reversePurchase(products, purchases[idx]);
            if (err) return this.fail(err);

            this.saveProducts(products);
            purchases.splice(idx, 1);
            this.write('olshop_purchases', purchases);
            return { ok: true };
        });
    },

    // ---------- PENJUALAN ----------
    getSales() { return this.read('olshop_sales'); },

    // Poin NASA per pcs sebuah produk (dari Master Produk); 0 kalau tidak tertaut / tidak ada poin
    nasaPerPcs(prod) {
        const cat = prod && prod.catalog_id ? this.getCatalog().find(c => c.id === prod.catalog_id) : null;
        return cat ? Math.round(this.perPcs(this.num(cat.nasa_points), cat.nasa_unit, cat.pcs_per_box) * 100) / 100 : 0;
    },
    // id 'CAT:<id katalog>' = produk katalog yang belum pernah direstok: dibuat otomatis dengan stok 0
    resolveProduct(products, id) {
        if (typeof id === 'string' && id.startsWith('CAT:')) {
            const cid = id.slice(4);
            let prod = products.find(p => p.catalog_id === cid);
            if (prod) return prod;
            const cat = this.getCatalog().find(c => c.id === cid);
            if (!cat) return null;
            prod = products.find(p => p.name.trim().toLowerCase() === cat.name.trim().toLowerCase());
            if (!prod) {
                prod = { id: this.uid('PRD'), name: cat.name, category: 'Umum', stock: 0,
                    base_price: Math.round(this.perPcs(cat.buy_price, cat.buy_unit, cat.pcs_per_box)),
                    sell_price: Math.round(this.perPcs(cat.sell_price, cat.sell_unit, cat.pcs_per_box)) };
                products.push(prod);
            }
            prod.catalog_id = cid;
            return prod;
        }
        return products.find(p => p.id === id);
    },

    // Validasi data penjualan, hitung total, dan (kalau status memotong stok) kurangi stok
    // di array `products` (di memori). keepHpp = { product_id: hpp } untuk mempertahankan
    // snapshot HPP lama saat edit. Return { error } atau { items, expenses, summary }.
    prepareSale(products, data, keepHpp = {}, keepNasa = {}) {
        const rawItems = data.items || [];
        if (rawItems.length === 0) return { error: 'Pilih minimal 1 produk yang dijual!' };
        // Offline selalu langsung Selesai (tanpa status pesanan)
        const status = data.channel === 'Offline' ? 'Selesai' : data.status;
        if (!VALID_STATUSES.includes(status)) return { error: 'Status pesanan tidak valid.' };

        const packingFee = this.num(data.packing_fee);
        const adminFee = this.num(data.platform_admin_fee);
        const otherCost = this.num(data.other_cost);
        const pacCommission = this.num(data.pac_commission);
        if (packingFee < 0 || adminFee < 0 || otherCost < 0 || pacCommission < 0) return { error: 'Biaya tidak boleh negatif.' };
        // Perantara (ongkir): nominal Rupiah, atau persen dari omset (form baru). Form lama mengirim seller_shipping langsung.
        const hasMiddleman = data.middleman_value !== undefined;
        const midMode = data.middleman_mode === 'percent' ? 'percent' : 'nominal';
        const midValue = this.num(data.middleman_value);
        if (hasMiddleman && (midValue < 0 || (midMode === 'percent' && midValue > 100))) {
            return { error: midMode === 'percent' ? 'Persentase perantara harus 0 sampai 100.' : 'Biaya perantara tidak boleh negatif.' };
        }
        let sellerShipping = hasMiddleman ? 0 : this.num(data.seller_shipping);
        if (!hasMiddleman && sellerShipping < 0) return { error: 'Biaya tidak boleh negatif.' };

        const items = [];
        for (const raw of rawItems) {
            const prod = this.resolveProduct(products, raw.product_id);
            const qty = Math.floor(this.num(raw.qty));
            const sellPrice = this.num(raw.sell_price);
            if (!prod) return { error: 'Ada baris yang belum memilih produk (atau produknya sudah dihapus).' };
            if (qty < 1) return { error: `Qty "${prod.name}" minimal 1.` };
            if (sellPrice < 0) return { error: `Harga jual "${prod.name}" tidak boleh negatif.` };
            items.push({ prod, product_id: prod.id, qty, sellPrice });
        }

        const stockOut = STOCK_OUT_STATUSES.includes(status);
        const orderForm = data.customer_name !== undefined;
        // Form pesanan: stok kosong TIDAK menghalangi transaksi, dan stok tidak pernah minus.
        // stock_mode 'deduct' = potong stok (maksimal sebesar stok yang ada); 'none' = jangan sentuh stok.
        const stockMode = orderForm ? (data.stock_mode === 'none' ? 'none' : 'deduct') : null;
        if (!orderForm && stockOut) {
            const err = this.checkStock(products, this.sumByProduct(items));
            if (err) return { error: err };
        }

        let totalGross = 0;
        let totalHpp = 0;
        let nasaAuto = 0;
        const processed = items.map(({ prod, qty, sellPrice }) => {
            const hppUnit = keepHpp[prod.id] !== undefined ? keepHpp[prod.id] : prod.base_price;
            const nasaUnit = keepNasa[prod.id] !== undefined ? keepNasa[prod.id] : this.nasaPerPcs(prod);
            totalGross += sellPrice * qty;
            totalHpp += hppUnit * qty;
            nasaAuto += nasaUnit * qty;
            const row = { product_id: prod.id, product_name: prod.name, qty, sell_price: sellPrice, hpp_unit: hppUnit };
            if (orderForm) {
                row.nasa_unit = nasaUnit;
                row.stock_taken = 0;
                if (stockOut && stockMode === 'deduct') {
                    row.stock_taken = Math.min(qty, Math.max(0, prod.stock));
                    prod.stock -= row.stock_taken;
                }
            } else if (stockOut) {
                prod.stock -= qty;
            }
            return row;
        });
        nasaAuto = Math.round(nasaAuto * 100) / 100;
        const manual = orderForm && !!data.nasa_manual && String(data.nasa_points).trim() !== '';
        const nasaTotal = manual ? Math.max(0, Math.round(this.num(data.nasa_points) * 100) / 100) : nasaAuto;

        if (hasMiddleman) sellerShipping = midMode === 'percent' ? Math.round(totalGross * midValue / 100) : midValue;
        const totalExpenses = packingFee + adminFee + sellerShipping + otherCost + pacCommission;
        const expenses = { packing_fee: packingFee, platform_admin_fee: adminFee, seller_shipping: sellerShipping };
        if (orderForm) { expenses.other_cost = otherCost; expenses.pac_commission = pacCommission; }
        return {
            status,
            stock_mode: stockMode,
            nasa: orderForm ? { auto: nasaAuto, total: nasaTotal, manual } : null,
            items: processed,
            expenses,
            summary: {
                gross_revenue: totalGross,
                total_hpp: totalHpp,
                total_expenses: totalExpenses,
                net_profit: totalGross - totalHpp - totalExpenses
            }
        };
    },

    // ---------- TIM INTANN: anggota (downline / dropship) & penjualan per anggota ----------
    // Penjualan tim hanya mencatat produk (dari katalog) + poin; TIDAK mengubah stok maupun omset toko.
    TEAM_CATS: ['downline', 'dropship'],
    TEAM_TARGET: 40, // poin untuk "tutup poin"
    getTeam() { return this.read('olshop_team'); },
    getTeamSales() { return this.read('olshop_team_sales'); },
    cleanMember(data, list, selfId = null) {
        const name = String(data.name || '').trim().replace(/\s+/g, ' ');
        if (!name) return { error: 'Nama wajib diisi.' };
        if (name.length > 80) return { error: 'Nama maksimal 80 karakter.' };
        if (!this.TEAM_CATS.includes(data.category)) return { error: 'Pilih kategori: downline atau dropship.' };
        if (list.some(m => m.id !== selfId && m.name.trim().toLowerCase() === name.toLowerCase())) return { error: `Nama "${name}" sudah ada di tim.` };
        return { value: { name, category: data.category } };
    },
    addMember(data) {
        return this.tx(() => {
            const list = this.getTeam();
            const c = this.cleanMember(data, list);
            if (c.error) return this.fail(c.error);
            list.push({ id: this.uid('TIM'), ...c.value, created: new Date().toISOString() });
            this.write('olshop_team', list);
            return { ok: true };
        });
    },
    updateMember(id, data) {
        return this.tx(() => {
            const list = this.getTeam();
            const m = list.find(x => x.id === id);
            if (!m) return this.fail('Anggota tidak ditemukan.');
            const c = this.cleanMember(data, list, id);
            if (c.error) return this.fail(c.error);
            Object.assign(m, c.value);
            this.write('olshop_team', list);
            // nama & kategori di catatan penjualan ikut diperbarui
            const sales = this.getTeamSales();
            sales.filter(s => s.member_id === id).forEach(s => { s.member_name = m.name; s.member_cat = m.category; });
            this.write('olshop_team_sales', sales);
            return { ok: true };
        });
    },
    // Hapus anggota beserta catatan penjualannya
    deleteMember(id) {
        return this.tx(() => {
            const list = this.getTeam();
            if (!list.some(x => x.id === id)) return this.fail('Anggota tidak ditemukan.');
            this.write('olshop_team', list.filter(x => x.id !== id));
            this.write('olshop_team_sales', this.getTeamSales().filter(s => s.member_id !== id));
            return { ok: true };
        });
    },
    // Poin NASA per pcs dari sebuah catatan katalog
    catalogPoints(cat) { return Math.round(this.perPcs(this.num(cat.nasa_points), cat.nasa_unit, cat.pcs_per_box) * 100) / 100; },
    // Tanggal 'YYYY-MM-DD' (atau ISO) -> ISO jam 12:00 waktu lokal (aman dari pergeseran zona waktu)
    dayToIso(v) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
        const dt = m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date();
        return Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
    },
    cleanTeamSale(data, team, catalog, keepNasa = {}) {
        const m = team.find(x => x.id === data.member_id);
        if (!m) return { error: 'Pilih anggota tim.' };
        const items = [];
        let auto = 0;
        for (const raw of (data.items || [])) {
            const cat = catalog.find(c => c.id === raw.catalog_id);
            const qty = Math.floor(this.num(raw.qty));
            if (!cat) return { error: 'Ada baris yang belum memilih produk dari katalog.' };
            if (qty < 1) return { error: `Qty "${cat.name}" minimal 1.` };
            const unit = keepNasa[cat.id] !== undefined ? keepNasa[cat.id] : this.catalogPoints(cat);
            items.push({ catalog_id: cat.id, product_name: cat.name, qty, nasa_unit: unit });
            auto += unit * qty;
        }
        if (!items.length) return { error: 'Pilih minimal 1 produk.' };
        auto = Math.round(auto * 100) / 100;
        const manual = !!data.points_manual && String(data.points).trim() !== '';
        const pts = manual ? this.num(data.points) : auto;
        if (pts < 0) return { error: 'Poin tidak boleh negatif.' };
        return { value: { date: this.dayToIso(data.date), member_id: m.id, member_name: m.name, member_cat: m.category, items,
            points_auto: auto, points: Math.round(pts * 100) / 100, manual, note: String(data.note || '').trim().slice(0, 200) } };
    },
    addTeamSale(data) {
        return this.tx(() => {
            const c = this.cleanTeamSale(data, this.getTeam(), this.getCatalog());
            if (c.error) return this.fail(c.error);
            const list = this.getTeamSales();
            list.unshift({ id: this.uid('TJL'), ...c.value });
            this.write('olshop_team_sales', list);
            return { ok: true };
        });
    },
    updateTeamSale(id, data) {
        return this.tx(() => {
            const list = this.getTeamSales();
            const s = list.find(x => x.id === id);
            if (!s) return this.fail('Catatan penjualan tidak ditemukan.');
            const keep = {};
            s.items.forEach(i => { if (i.nasa_unit !== undefined) keep[i.catalog_id] = i.nasa_unit; });
            const c = this.cleanTeamSale(data, this.getTeam(), this.getCatalog(), keep);
            if (c.error) return this.fail(c.error);
            Object.assign(s, c.value);
            this.write('olshop_team_sales', list);
            return { ok: true };
        });
    },
    deleteTeamSale(id) {
        return this.tx(() => {
            const list = this.getTeamSales();
            if (!list.some(x => x.id === id)) return this.fail('Catatan penjualan tidak ditemukan.');
            this.write('olshop_team_sales', list.filter(x => x.id !== id));
            return { ok: true };
        });
    },

    // ---------- DATA PEMESAN & PETUGAS (riwayat untuk auto-complete) ----------
    getCustomers() { return this.read('olshop_customers'); },
    getProcessors() { return this.read('olshop_processors'); },
    digits(s) { return String(s || '').replace(/\D/g, ''); },
    // Simpan / perbarui pemesan (kunci: nama + nomor HP). Mengisi ulang alamat terbaru.
    rememberCustomer(c) {
        const name = String(c.name || '').trim();
        if (!name) return;
        const phone = String(c.phone || '').trim(), address = String(c.address || '').trim();
        const list = this.getCustomers();
        const key = x => x.name.trim().toLowerCase() + '|' + this.digits(x.phone);
        const me = { name, phone, address };
        const found = list.find(x => key(x) === key(me));
        const now = new Date().toISOString();
        if (found) { found.address = address || found.address; found.phone = phone || found.phone; found.last_used = now; found.count = (found.count || 0) + 1; }
        else list.push({ id: this.uid('CUS'), name, phone, address, last_used: now, count: 1 });
        this.write('olshop_customers', list);
    },
    rememberProcessor(name) {
        name = String(name || '').trim();
        if (!name) return;
        const list = this.getProcessors();
        const found = list.find(x => x.name.toLowerCase() === name.toLowerCase());
        const now = new Date().toISOString();
        if (found) { found.name = name; found.last_used = now; found.count = (found.count || 0) + 1; }
        else list.push({ name, last_used: now, count: 1 });
        this.write('olshop_processors', list);
    },
    // Cari pemesan berdasarkan nama / nomor HP (terbaru dulu)
    searchCustomers(q, limit = 6) {
        q = String(q || '').trim().toLowerCase();
        const qd = this.digits(q);
        return this.getCustomers()
            .filter(c => !q || c.name.toLowerCase().includes(q) || (qd.length >= 3 && this.digits(c.phone).includes(qd)))
            .sort((a, b) => String(b.last_used).localeCompare(String(a.last_used)))
            .slice(0, limit);
    },
    // Nomor resi otomatis: BKH-YYMMDD-XXXXX (huruf/angka tanpa yang mirip), dijamin tidak kembar
    newTrackingNo(now = new Date()) {
        const used = new Set(this.getSales().map(s => s.tracking_no).filter(Boolean));
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const p = n => String(n).padStart(2, '0');
        const day = String(now.getFullYear()).slice(2) + p(now.getMonth() + 1) + p(now.getDate());
        for (let t = 0; t < 50; t++) {
            let r = '';
            const bytes = (window.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(5)) : Array.from({ length: 5 }, () => Math.floor(Math.random() * 256));
            for (let i = 0; i < 5; i++) r += chars[bytes[i] % chars.length];
            const no = `BKH-${day}-${r}`;
            if (!used.has(no)) return no;
        }
        return `BKH-${day}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    },
    // Data tambahan form pesanan (hanya ada jika form baru yang mengirim). Return objek bidang untuk disimpan di transaksi.
    orderMeta(data, existing = null) {
        if (data.customer_name === undefined) return {};
        const t = v => String(v || '').trim();
        const offline = data.channel === 'Offline';
        let tracking = offline ? '' : t(data.tracking_no);
        const clash = tracking && this.getSales().some(s => s.tracking_no === tracking && (!existing || s.id !== existing.id));
        if (!offline && (!tracking || clash)) tracking = (existing && existing.tracking_no && !clash) ? existing.tracking_no : this.newTrackingNo();
        const meta = {
            free_product: t(data.free_product),
            other_cost_note: t(data.other_cost_note),
            payment_method: t(data.payment_method),
            testimonial: !!data.testimonial,
            social: t(data.social),
            tracking_no: tracking,
            processed_by: t(data.processed_by),
            middleman: { mode: data.middleman_mode === 'percent' ? 'percent' : 'nominal', value: this.num(data.middleman_value) }
        };
        // Tanpa nama (mis. edit transaksi lama): jangan membuat catatan pemesan kosong
        if (t(data.customer_name)) meta.customer = { name: t(data.customer_name), phone: t(data.customer_phone), address: t(data.customer_address) };
        return meta;
    },

    addSale(data) {
        return this.tx(() => {
            const products = this.getProducts();
            const r = this.prepareSale(products, data);
            if (r.error) return this.fail(r.error);

            this.saveProducts(products);
            const now = new Date().toISOString();
            const sales = this.getSales();
            sales.unshift({
                id: this.uid('TRX'),
                date: now,
                completed_at: r.status === 'Selesai' ? now : null, // dipakai untuk omset bulanan
                channel: data.channel,
                status: r.status,
                items: r.items,
                expenses: r.expenses,
                summary: r.summary,
                ...(r.stock_mode ? { stock_mode: r.stock_mode, nasa: r.nasa } : {}),
                ...this.orderMeta(data)
            });
            if (data.customer_name !== undefined) { this.rememberCustomer({ name: data.customer_name, phone: data.customer_phone, address: data.customer_address }); this.rememberProcessor(data.processed_by); }
            this.write('olshop_sales', sales);
            return { ok: true };
        });
    },

    // Edit transaksi: stok lama dikembalikan dulu, data baru divalidasi & diterapkan.
    // Kalau validasi gagal (mis. stok kurang), TIDAK ada yang disimpan.
    // ID, tanggal, dan snapshot HPP lama (untuk produk yang sama) dipertahankan.
    updateSale(saleId, data) {
        return this.tx(() => {
            const sales = this.getSales();
            const sale = sales.find(s => s.id === saleId);
            if (!sale) return this.fail('Transaksi tidak ditemukan.');

            const products = this.getProducts();
            if (STOCK_OUT_STATUSES.includes(sale.status)) this.restoreStock(products, sale.items);

            const keepHpp = {}, keepNasa = {};
            sale.items.forEach(i => { keepHpp[i.product_id] = i.hpp_unit; if (i.nasa_unit !== undefined) keepNasa[i.product_id] = i.nasa_unit; });

            const r = this.prepareSale(products, data, keepHpp, keepNasa);
            if (r.error) return this.fail(r.error);

            this.saveProducts(products);
            sale.channel = data.channel;
            sale.items = r.items;
            sale.expenses = r.expenses;
            sale.summary = r.summary;
            if (r.stock_mode) { sale.stock_mode = r.stock_mode; sale.nasa = r.nasa; }
            if (r.status === 'Selesai') {
                if (sale.status !== 'Selesai' || !sale.completed_at) sale.completed_at = new Date().toISOString();
            } else {
                sale.completed_at = null;
            }
            sale.status = r.status;
            Object.assign(sale, this.orderMeta(data, sale));
            if (data.customer_name !== undefined) { this.rememberCustomer({ name: data.customer_name, phone: data.customer_phone, address: data.customer_address }); this.rememberProcessor(data.processed_by); }
            this.write('olshop_sales', sales);
            return { ok: true };
        });
    },

    // Hapus transaksi. Kalau stok sudah terpotong (Dikirim/Selesai), stok dikembalikan.
    deleteSale(saleId) {
        return this.tx(() => {
            const sales = this.getSales();
            const sale = sales.find(s => s.id === saleId);
            if (!sale) return this.fail('Transaksi tidak ditemukan.');

            if (STOCK_OUT_STATUSES.includes(sale.status)) {
                const products = this.getProducts();
                this.restoreStock(products, sale.items);
                this.saveProducts(products);
            }
            this.write('olshop_sales', sales.filter(s => s.id !== saleId));
            return { ok: true };
        });
    },

    // Aturan stok: berkurang saat status MASUK ke Dikirim/Selesai, kembali saat KELUAR.
    // Dikirim <-> Selesai tidak mengubah stok.
    updateSaleStatus(saleId, newStatus) {
        return this.tx(() => {
            if (!VALID_STATUSES.includes(newStatus)) return this.fail('Status tidak valid.');

            const sales = this.getSales();
            const sale = sales.find(s => s.id === saleId);
            if (!sale) return this.fail('Transaksi tidak ditemukan.');
            if (sale.channel === 'Offline') return this.fail('Transaksi offline tidak memiliki status pesanan.');
            if (sale.status === newStatus) return { ok: true };

            const wasOut = STOCK_OUT_STATUSES.includes(sale.status);
            const nowOut = STOCK_OUT_STATUSES.includes(newStatus);

            if (wasOut !== nowOut) {
                const products = this.getProducts();
                if (nowOut && sale.stock_mode) {
                    // Transaksi dari form baru: potong sebanyak stok yang ada (tidak pernah minus), atau tidak sama sekali
                    sale.items.forEach(i => {
                        const prod = products.find(p => p.id === i.product_id);
                        i.stock_taken = 0;
                        if (prod && sale.stock_mode === 'deduct') { i.stock_taken = Math.min(i.qty, Math.max(0, prod.stock)); prod.stock -= i.stock_taken; }
                    });
                } else if (nowOut) {
                    const qtyMap = this.sumByProduct(sale.items);
                    const err = this.checkStock(products, qtyMap);
                    if (err) return this.fail(err);
                    for (const id in qtyMap) {
                        const prod = products.find(p => p.id === id);
                        if (prod) prod.stock -= qtyMap[id];
                    }
                } else {
                    this.restoreStock(products, sale.items);
                }
                this.saveProducts(products);
            }

            sale.status = newStatus;
            sale.completed_at = newStatus === 'Selesai' ? new Date().toISOString() : null;
            this.write('olshop_sales', sales);
            return { ok: true };
        });
    },

    // ---------- EKSPOR CSV ----------
    // Pemisah ';' agar terbuka rapi di Excel versi Indonesia & Google Sheets.
    csvCell(v) {
        if (v === null || v === undefined) return '';
        if (typeof v === 'number') return String(v);
        let s = String(v);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;           // cegah formula injection
        if (/[;"\n\r,]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
        return s;
    },
    fmtDate(iso) {
        const d = new Date(iso);
        const p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    },

    // list opsional: ekspor daftar yang sedang ditampilkan (mis. hasil filter Riwayat)
    exportSalesCSV(list) {
        const rows = [['ID Transaksi', 'Tanggal', 'Selesai', 'Channel', 'Status', 'Item', 'Total Omset', 'Total HPP', 'Biaya Operasional', 'Laba Bersih']];
        (list || this.getSales()).forEach(s => rows.push([
            s.id, this.fmtDate(s.date), s.completed_at ? this.fmtDate(s.completed_at) : '', s.channel, s.status,
            (s.items || []).map(i => i.product_name + ' x' + i.qty).join(', '),
            s.summary.gross_revenue, s.summary.total_hpp, s.summary.total_expenses, s.summary.net_profit
        ]));
        this.downloadCSV(rows, 'Riwayat_Penjualan_Berkah.Intann.csv');
    },

    exportProductsCSV() {
        const rows = [['ID Produk', 'Nama Produk', 'Kategori', 'Harga Modal (HPP)', 'Harga Jual', 'Stok', 'Total Aset Nilai']];
        this.getProducts().forEach(p => rows.push([
            p.id, p.name, p.category, p.base_price, p.sell_price, p.stock, p.base_price * p.stock
        ]));
        this.downloadCSV(rows, 'Stok_Produk_Berkah.Intann.csv');
    },

    // Blob + BOM (bukan data URI) supaya '#', koma, dan huruf non-ASCII aman
    downloadCSV(rows, filename) {
        const content = '\uFEFF' + rows.map(r => r.map(c => this.csvCell(c)).join(';')).join('\r\n');
        this.downloadBlob(new Blob([content], { type: 'text/csv;charset=utf-8;' }), filename);
    },
    // Unduh Blob sebagai file (dipakai CSV, Excel, dan backup JSON)
    downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
};

DB.init();
