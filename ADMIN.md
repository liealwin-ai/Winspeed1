# Admin Website Winspeed

Halaman admin: **`/admin.html`**. Lewat halaman ini admin bisa mengubah teks, gambar, produk, kategori, logo, project showcase, dan galeri tanpa menyentuh kode.

## Cara kerja

- Isi website disimpan di Supabase (project `liealwin@gmail.com's Project`, tabel berawalan `winspeed_`).
- `cms/cms.js` memuat isi dari database saat halaman dibuka. Kalau database tidak bisa dihubungi, website otomatis memakai isi bawaan di `index.html`.
- Elemen yang bisa diedit diberi atribut `data-cms`, `data-cms-list`, `data-cms-img`, atau `data-cms-bg` di `index.html`.
- Produk, kategori, logo, project, dan galeri sepenuhnya diambil dari database.

## Menambah / menghapus admin

Admin = email yang terdaftar di tabel `winspeed_admins`. Lewat Supabase → SQL Editor:

```sql
insert into public.winspeed_admins (email) values ('nama@1winspeed.com');   -- tambah
delete from public.winspeed_admins where email = 'nama@1winspeed.com';     -- hapus
```

Setelah ditambahkan, orang tersebut membuka `/admin.html` → **Aktivasi akun admin**, membuat password, lalu mengonfirmasi lewat email.

## Kalau mengubah `index.html` secara manual

Teks yang memiliki `data-cms="…"` diambil dari database. Mengubah teks itu langsung di HTML **tidak** akan terlihat; ubahlah lewat admin. Untuk menambah bagian baru yang bisa diedit, beri atribut `data-cms="kunci-baru"` lalu tambahkan baris dengan kunci yang sama ke tabel `winspeed_content`.
