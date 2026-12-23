/*
 * Pembacaan (OCR) pindaian dokumen bertanda tangan yang digabung dalam satu berkas. V1.1
 * Seluruh proses berjalan di browser operator: isi dokumen TIDAK dikirim ke layanan OCR pihak lain.
 * Yang diunduh dari internet hanya programnya (pdf.js, Tesseract.js) dan kamus bahasa Indonesia.
 * Yang dikenali adalah JUDUL form di bagian atas halaman, lalu isinya dicocokkan dengan data poktan. Tanda tangan, stempel dan materai tidak bisa diperiksa.
 * Berkas ini sama persis untuk HOK 40 dan HOK 15+25; daftar form diambil dari HOK.SLOT.ttd.
 */
var OCR = (function () {
  'use strict';
  var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  var TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  var SISI = 1700;                      // sisi terpanjang halaman saat dibaca (±145 dpi untuk A4)
  var ATAS = 0.45;                      // hanya bagian atas halaman yang dibaca: judul form ada di sana

  // ------------------------------------------------------------------ pengenalan judul
  function huruf(t) { return String(t || '').toUpperCase().replace(/[^A-Z]/g, ''); }
  function jarak(a, b) {
    var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      var kiri = p[0]; p[0] = i;
      for (j = 1; j <= b.length; j++) { var t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, kiri + (a[i - 1] === b[j - 1] ? 0 : 1)); kiri = t; }
    }
    return p[b.length];
  }
  function mirip(a, b) { var m = Math.max(a.length, b.length); return m ? 1 - jarak(a, b) / m : 0; }
  // teks memuat kata (boleh salah baca sedikit)
  function memuat(teks, kata) {
    if (teks.indexOf(kata) >= 0) return true;
    for (var i = 0; i + kata.length <= teks.length; i++) if (jarak(teks.substr(i, kata.length), kata) <= Math.floor(kata.length * 0.15)) return true;
    return false;
  }
  // judul harus berdiri sendiri di barisnya; penyebutan nama form di dalam kalimat atau daftar periksa tidak dihitung
  var JUDUL = [
    ['-', ['DAFTARDOKUMENPELAKSANAANPENYALURANHOK', 'BERKASSPJHOK', 'KTPPENERIMAPETANIPEKERJAKEGIATAN', 'FOTOKTPKETUABUKUREKENINGKELOMPOKTANIDANNPWPKELOMPOKTANI', 'DATAKELOMPOKTANIPENERIMABANTUAN']],
    ['F01', ['SURATPERJANJIANKERJASAMASPK', 'SURATPERJANJIANKERJASAMA']],
    ['F02', ['SURATPERNYATAANTANGGUNGJAWABMUTLAKSPTJM', 'SURATPERNYATAANTANGGUNGJAWABMUTLAK']],
    ['F03', ['RENCANAUSULANKERJAKELOMPOK', 'RENCANAUSAHAKEGIATANKELOMPOK', 'RENCANAUSULANKEGIATANKELOMPOK']],
    ['F05', ['DAFTARHADIR', 'DAFTARHADIRKERJA']],
    ['F06', ['LAPORANPELAKSANAANKEGIATAN']],
    ['F07', ['BERITAACARAPEMERIKSAANPEKERJAAN', 'BERITAACARAPEMERIKSAANHASILPEKERJAAN']],
    ['F08', ['BERITAACARASERAHTERIMAHASILPEKERJAAN', 'BERITAACARASERAHTERIMA']],
    ['F09', ['TANDATERIMAPEMBAYARAN']],
    ['F10', ['DOKUMENTASI']],
    ['F11', ['KWITANSI', 'KUITANSI']]
  ];
  // hasil: { form: 'F05' | '-' | '', slot: 'F05_Daftar_Hadir_Penanaman' | '', ragu: true bila jenis pekerjaan tidak terbaca }
  function kenali(teks, daftar) {
    var baris = String(teks || '').split(/\n/).map(huruf).filter(function (b) { return b.length > 3; }), semua = baris.join(''), i, form = '';
    if (memuat(semua, 'DAFTARDOKUMENPELAKSANAAN') || memuat(semua, 'KTPPENERIMAPETANI') || memuat(semua, 'FOTOKTPKETUA')) return { form: '-', slot: '' };
    for (i = 0; i < baris.length && !form; i++) {
      var calon = [baris[i]]; if (baris[i + 1]) calon.push(baris[i] + baris[i + 1]);
      var skor = 0;
      JUDUL.forEach(function (j) { j[1].forEach(function (t) { calon.forEach(function (c) { var m = mirip(c, t); if (m >= 0.8 && m > skor) { skor = m; form = j[0]; } }); }); });
    }
    if (!form || form === '-') return { form: form, slot: '' };
    var cocok = daftar.filter(function (s) { return s.indexOf(form) === 0; });
    if (cocok.length <= 1) return { form: form, slot: cocok[0] || '' };
    var tanam = memuat(semua, 'PENANAMAN'), olah = memuat(semua, 'PENGOLAHANTANAH') || memuat(semua, 'PENYIAPANLAHAN') || memuat(semua, 'PENGOLAHANLAHAN');
    if (tanam === olah) return { form: form, slot: '', ragu: true };
    return { form: form, slot: cocok.filter(function (s) { return (tanam ? /Penanaman$/ : /Pengolahan$/).test(s); })[0] || '' };
  }

  // ------------------------------------------------------------------ pencocokan isi dengan data poktan
  function inti(nama) { return huruf(String(nama || '').replace(/^\s*(gabungan\s+kelompok\s+tani|kelompok\s+tani|gapoktan|poktan|koperasi(\s+tani)?|kabupaten|kab\.?|kota|kt\.?)\s+/i, '')); }
  // true bila nilai yang terbaca jelas bukan nama yang diharapkan; nama yang terpotong ke baris berikutnya tidak dianggap beda
  function lain(nilai, harap) {
    var a = inti(nilai); if (a.length < 4) return false;
    return mirip(a, harap) < 0.75 && !memuat(a, harap) && !(a.length >= 5 && memuat(harap, a));
  }
  function rapi(t) { return String(t).replace(/[^A-Za-z0-9 .'-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); }
  /*
   * acuan: { keg, kegLain: [nama kegiatan lain], poktan, kab, skema: '40' | '1525' }
   * hasil: [{ apa, tertulis, harap }]; hanya yang jelas berbeda. Yang tidak terbaca tidak dilaporkan sebagai salah.
   */
  function cocokkan(teks, form, acuan) {
    if (!acuan) return [];
    var baris = String(teks || '').split(/\n/), semua = huruf(teks), out = [];
    function posisi(k) { var t = huruf(k); if (!memuat(semua, t)) return -1; for (var i = 0; i + t.length <= semua.length; i++) if (jarak(semua.substr(i, t.length), t) <= Math.floor(t.length * 0.15)) return i; return semua.indexOf(t); }
    // jenis kegiatan: SPK boleh menyebut kegiatan lain di isi, asal kegiatan yang benar disebut lebih dulu
    var pk = acuan.keg ? posisi(acuan.keg) : -1;
    (acuan.kegLain || []).forEach(function (k) {
      var pl = posisi(k); if (!acuan.keg || pl < 0) return;
      if (pk < 0 || pl < pk || form !== 'F01') out.push({ apa: 'kegiatan', tertulis: k, harap: acuan.keg });
    });
    // skema: berkas HOK 40 terunggah di HOK 15+25 atau sebaliknya
    if (acuan.skema === '40' && memuat(semua, 'DANPENANAMAN')) out.push({ apa: 'skema', tertulis: 'HOK 15+25 (ada penanaman)', harap: 'HOK 40' });
    if (acuan.skema === '1525' && memuat(semua, 'BONGKARRATOONDANPENGOLAHANTANAH') && !memuat(semua, 'PENANAMAN')) out.push({ apa: 'skema', tertulis: 'HOK 40 (tanpa penanaman)', harap: 'HOK 15+25' });
    function nama(apa, harap, pola) {
      var h = inti(harap); if (h.length < 4 || memuat(semua, h)) return;
      for (var i = 0; i < baris.length; i++) for (var j = 0; j < pola.length; j++) {
        var m = baris[i].match(pola[j]); if (!m) continue;
        var v = m[1].split(/[,(]|\b(?:desa|kec|kecamatan|kab|kabupaten|prov|provinsi|alamat|luas|jenis)\b/i)[0];
        if (inti(v).length >= 4) { if (lain(v, h)) out.push({ apa: apa, tertulis: rapi(v), harap: harap }); return; }
      }
    }
    nama('nama kelompok', acuan.poktan, [/:.*?(?:kelompok\s*tani|poktan)\s+(.+)$/i, /(?:kelompok\s*tani|gapoktan|koperasi(?:\s*tani)?)\s*[:;]\s*(.+)$/i]);
    nama('kabupaten', acuan.kab, [/kabupaten\s+(.+?)\s+prov/i, /kabupaten\s*[:;]\s*(.+)$/i]);
    return out;
  }

  // ------------------------------------------------------------------ pustaka
  var MUAT = {};
  function skrip(url) {
    return MUAT[url] || (MUAT[url] = new Promise(function (ok, no) {
      var el = document.createElement('script'); el.src = url; el.onload = ok;
      el.onerror = function () { delete MUAT[url]; el.remove(); no(new Error('Program pembaca tidak bisa diunduh. Periksa koneksi internet.')); };
      document.head.appendChild(el);
    }));
  }
  function pdfjs() { return skrip(PDFJS + 'pdf.min.js').then(function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; return window.pdfjsLib; }); }

  // ------------------------------------------------------------------ halaman: dari PDF atau dari beberapa foto
  function gambar(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { ok({ im: im, url: url }); }; im.onerror = function () { URL.revokeObjectURL(url); no(new Error('Gambar tidak bisa dibaca: ' + file.name)); };
      im.src = url;
    });
  }
  function kanvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return c; }
  // sumber: { n, teks(i) -> teks digital bila ada, kanvas(i, sisi), tutup() }
  function sumberFoto(files) {
    return { n: files.length, teks: function () { return Promise.resolve(''); }, tutup: function () {},
      kanvas: function (i, sisi) {
        return gambar(files[i]).then(function (g) {
          var w = g.im.naturalWidth, h = g.im.naturalHeight, k = Math.min(1, sisi / Math.max(w, h)), c = kanvas(w * k, h * k);
          c.getContext('2d').drawImage(g.im, 0, 0, c.width, c.height); URL.revokeObjectURL(g.url); return c;
        });
      } };
  }
  function sumberPdf(buf) {
    return pdfjs().then(function (lib) { return lib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise; }).then(function (doc) {
      return { n: doc.numPages, tutup: function () { doc.destroy(); },
        teks: function (i) {
          return doc.getPage(i + 1).then(function (pg) { return pg.getTextContent(); }).then(function (t) {
            var out = '', y = null;
            t.items.forEach(function (it) { if (!it.str) return; if (y !== null && Math.abs(it.transform[5] - y) > 3) out += '\n'; out += it.str; y = it.transform[5]; });
            return out;
          });
        },
        kanvas: function (i, sisi) {
          return doc.getPage(i + 1).then(function (pg) {
            var v = pg.getViewport({ scale: 1 }); v = pg.getViewport({ scale: sisi / Math.max(v.width, v.height) });
            var c = kanvas(v.width, v.height);
            // intent print: tetap berjalan walau operator pindah ke tab lain (mode tampilan berhenti saat tab tersembunyi)
            return pg.render({ canvasContext: c.getContext('2d'), viewport: v, intent: 'print' }).promise.then(function () { pg.cleanup(); return c; });
          });
        } };
    }).catch(function (er) {
      if (er && er.name === 'PasswordException') throw new Error('PDF dikunci dengan kata sandi. Simpan ulang tanpa kata sandi.');
      if (er && er.name === 'InvalidPDFException') throw new Error('Berkas PDF rusak atau tidak lengkap.');
      throw er;
    });
  }

  // ------------------------------------------------------------------ baca semua halaman
  function putarAtas(c, der) {
    var tegak = der % 180 === 0, w = tegak ? c.width : c.height, h = tegak ? c.height : c.width, o = kanvas(w, h * ATAS), x = o.getContext('2d');
    x.translate(w / 2, h / 2); x.rotate(der * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2);
    return o;
  }
  /*
   * daftar: kode slot form yang wajib; kabar(teks, bagian 0..1); batal(): true bila dihentikan.
   * acuan (opsional): data poktan untuk cocokkan().
   * hasil: { n, hal: { slot: [nomor halaman] }, ragu: [{form, hal}], salah: [{form, slot, hal, beda}], dibaca }
   * Halaman yang isinya tidak cocok masuk ke salah, bukan hal, sehingga formnya tidak tercentang otomatis.
   */
  function baca(sumber, daftar, kabar, batal, acuan) {
    var hal = {}, ragu = [], salah = [], selesai = 0, i = 0, workers = [], dibaca = 0, siapW = null;
    function lengkap() { return daftar.every(function (s) { return hal[s] || salah.some(function (x) { return x.slot === s; }); }); }
    function catat(k, no) { if (k.beda && k.beda.length) salah.push({ form: k.form, slot: k.slot, hal: no, beda: k.beda }); else if (k.slot) (hal[k.slot] = hal[k.slot] || []).push(no); else if (k.ragu) ragu.push({ form: k.form, hal: no }); }
    function periksa(t) { var k = kenali(t, daftar); if (k.form && k.form !== '-') k.beda = cocokkan(t, k.form, acuan); return k; }
    function pembaca(ke) {
      if (!siapW) siapW = skrip(TESS);
      return siapW.then(function () { return workers[ke] || window.Tesseract.createWorker('ind').then(function (w) { workers[ke] = w; return w; }); });
    }
    function satu(no, ke) {
      return sumber.teks(no).then(function (t) {
        if (huruf(t).length > 60) return periksa(t.split('\n').slice(0, 40).join('\n'));
        return sumber.kanvas(no, SISI).then(function (c) {
          var arah = [0, 90, 270, 180];
          var coba = function (a) {
            if (a >= arah.length || batal()) return { form: '', slot: '' };
            return pembaca(ke).then(function (w) { return w.recognize(putarAtas(c, arah[a])); }).then(function (r) {
              var k = periksa(r.data.text);
              // teks terbaca jelas tetapi tanpa judul = halaman lanjutan, tidak perlu dicoba miring
              var kata = (r.data.words || []).filter(function (x) { return x.confidence > 70 && huruf(x.text).length > 3; }).length;
              return k.form || kata >= 12 ? k : coba(a + 1);
            });
          };
          return coba(0);
        });
      }).then(function (k) { catat(k, no + 1); dibaca++; });
    }
    function jalan(ke) {
      if (i >= sumber.n || batal() || lengkap()) return Promise.resolve();
      var no = i++;
      return satu(no, ke).then(function () { selesai++; kabar('Membaca halaman ' + selesai + ' dari ' + sumber.n + '…', selesai / sumber.n); return jalan(ke); });
    }
    kabar('Menyiapkan pembaca dokumen…', 0);
    var tutup = function () { workers.forEach(function (w) { if (w) w.terminate(); }); };
    var n = (navigator.hardwareConcurrency || 2) >= 4 && sumber.n > 2 ? 2 : 1, antre = [];
    for (var q = 0; q < n; q++) antre.push(jalan(q));
    return Promise.all(antre).then(function () {
      tutup(); Object.keys(hal).forEach(function (s) { hal[s].sort(function (a, b) { return a - b; }); });
      salah.sort(function (a, b) { return a.hal - b.hal; });
      return { n: sumber.n, hal: hal, ragu: ragu, salah: salah, dibaca: dibaca };
    }, function (er) { i = sumber.n; tutup(); throw er; });
  }

  // ------------------------------------------------------------------ susun ulang menjadi PDF kecil (tiap halaman satu JPEG)
  function pdfDariJpeg(hal) {
    var enc = function (t) { var u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
    var bagian = [], pos = 0, offs = [], tulis = function (x) { var u = typeof x === 'string' ? enc(x) : x; bagian.push(u); pos += u.length; };
    var obj = function (no, isi, aliran) { offs[no] = pos; tulis(no + ' 0 obj\n' + isi); if (aliran) { tulis('\nstream\n'); tulis(aliran); tulis('\nendstream'); } tulis('\nendobj\n'); };
    tulis('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Count ' + hal.length + ' /Kids [' + hal.map(function (h, i) { return (3 + i * 3) + ' 0 R'; }).join(' ') + '] >>');
    hal.forEach(function (h, i) {
      var a = 3 + i * 3, k = 842 / Math.max(h.w, h.h), W = (h.w * k).toFixed(2), H = (h.h * k).toFixed(2), isi = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /G Do Q';
      obj(a, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /G ' + (a + 1) + ' 0 R >> >> /Contents ' + (a + 2) + ' 0 R >>');
      obj(a + 1, '<< /Type /XObject /Subtype /Image /Width ' + h.w + ' /Height ' + h.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + h.data.length + ' >>', h.data);
      obj(a + 2, '<< /Length ' + isi.length + ' >>', enc(isi));
    });
    var x = pos, n = 3 + hal.length * 3;
    tulis('xref\n0 ' + n + '\n0000000000 65535 f \n');
    for (var i = 1; i < n; i++) tulis(('0000000000' + offs[i]).slice(-10) + ' 00000 n \n');
    tulis('trailer\n<< /Size ' + n + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF');
    var out = new Uint8Array(pos), o = 0; bagian.forEach(function (b) { out.set(b, o); o += b.length; });
    return out.buffer;
  }
  function kecilkan(sumber, maks, kabar, batal) {
    var tingkat = [[1800, 0.7], [1500, 0.6], [1250, 0.5]]; // lebih kecil dari ini angka NIK mulai kabur
    function pakai(t) {
      if (t >= tingkat.length) return Promise.reject(new Error('Berkas ' + sumber.n + ' halaman ini tetap lebih dari 10 MB setelah dikecilkan. Pindai ulang dengan 150 dpi.'));
      var hal = [], total = 0, i = 0;
      var maju = function () {
        if (batal()) return Promise.reject(new Error('Dibatalkan'));
        if (i >= sumber.n) return Promise.resolve(pdfDariJpeg(hal));
        return sumber.kanvas(i, tingkat[t][0]).then(function (c) {
          return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', tingkat[t][1]); }).then(function (b) { return b.arrayBuffer(); }).then(function (buf) {
            hal.push({ w: c.width, h: c.height, data: new Uint8Array(buf) }); total += buf.byteLength + 700; i++;
            kabar('Mengecilkan halaman ' + i + ' dari ' + sumber.n + '…', i / sumber.n);
            // hentikan lebih awal bila perkiraan ukuran akhir jelas melewati batas
            if (total > maks || (i >= 4 && total / i * sumber.n > maks * 1.15)) return pakai(t + 1);
            return maju();
          });
        });
      };
      return maju();
    }
    return pakai(0);
  }

  return { kenali: kenali, cocokkan: cocokkan, sumberPdf: sumberPdf, sumberFoto: sumberFoto, baca: baca, kecilkan: kecilkan, pdfDariJpeg: pdfDariJpeg };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = OCR;
