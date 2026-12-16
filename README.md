# Film Arşivim

iPhone'da ana ekrana eklenip uygulama gibi çalışan film/dizi arşivi (PWA). Mac veya App Store gerekmez.

- Film/dizi adını yaz → IMDb'den afiş, konu, tür, yönetmen, oyuncular gelir
- Puanlar: IMDb (oy sayısıyla), Rotten Tomatoes, Metacritic
- Kendi puanın (1–10), "İzledim" işareti, not
- Liste yapıştırarak toplu ekleme (`Dune (2021)` gibi yıl da yazılabilir)
- Filtre (film/dizi, izlendi/izlenecek), arama, sıralama
- JSON olarak yedekleme / geri yükleme

Veriler telefonda (tarayıcı belleğinde) tutulur. IMDb'nin herkese açık bir API'si olmadığı için veriler IMDb verisini sunan **OMDb API** üzerinden çekilir; konu metinleri İngilizcedir.

## 1. OMDb anahtarı al

<https://www.omdbapi.com/apikey.aspx> → **FREE** (günde 1000 sorgu) → e-postana gelen bağlantıyla anahtarı etkinleştir. Uygulamada ⚙︎ Ayarlar'a yapıştır.

## 2. iPhone'a kur

Uygulama sadece statik dosyalardan oluşur (`index.html`, `app.js`, `style.css`, `sw.js`, `manifest.json`, `icons/`). Bir HTTPS adresinde yayınlanması yeterli, örneğin **GitHub Pages**:

1. GitHub'da yeni bir depo aç, bu klasörün içeriğini yükle.
2. Settings → Pages → Branch: `main` / root → Save.
3. Birkaç dakika sonra `https://<kullanıcı-adın>.github.io/<depo>/` adresi açılır.
4. iPhone'da **Safari** ile bu adresi aç → Paylaş → **Ana Ekrana Ekle**.

(Netlify Drop'a klasörü sürükleyip bırakmak da aynı işi görür.)

## Bilgisayarda deneme

```powershell
python -m http.server 8765 --directory film-arsiv
```

Sonra <http://localhost:8765>. Aynı Wi-Fi'daki iPhone'dan `http://<bilgisayarın-IP'si>:8765` ile de açılabilir (HTTPS olmadığı için çevrimdışı önbellek çalışmaz).

## Notlar

- Arşiv tarayıcı belleğinde durur; Safari verilerini silersen gider. Ara sıra Ayarlar → **Dışa aktar** ile yedek al.
- İkonları yeniden üretmek için: `python tools/make_icons.py`
