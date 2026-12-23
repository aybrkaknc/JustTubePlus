<a id="readme-top"></a>

[![Stargazers][stars-shield]][stars-url]
[![Forks][forks-shield]][forks-url]
[![Issues][issues-shield]][issues-url]
[![GPL-3.0 License][license-shield]][license-url]

<br />
<div align="center">
  <a href="https://github.com/aybrkaknc/JustTubePlus">
    <img src="extension/icons/icon-128.png" alt="Logo" width="96" height="96">
  </a>

  <h3 align="center">JustTubePlus</h3>

  <p align="center">
    Özlediğin oynatıcı araçlarıyla daha sakin bir YouTube.
    <br />
    <a href="README.md">English</a> | Türkçe
    <br />
    <br />
    <a href="https://github.com/aybrkaknc/JustTubePlus/issues/new">Hata Bildir</a>
    &middot;
    <a href="https://github.com/aybrkaknc/JustTubePlus/issues/new">Özellik İste</a>
  </p>
</div>

<details>
  <summary>İçindekiler</summary>
  <ol>
    <li>
      <a href="#proje-hakkında">Proje Hakkında</a>
      <ul>
        <li><a href="#özellikler">Özellikler</a></li>
        <li><a href="#kullanılan-teknolojiler">Kullanılan Teknolojiler</a></li>
      </ul>
    </li>
    <li>
      <a href="#başlarken">Başlarken</a>
      <ul>
        <li><a href="#gereksinimler">Gereksinimler</a></li>
        <li><a href="#kurulum">Kurulum</a></li>
      </ul>
    </li>
    <li><a href="#kullanım">Kullanım</a></li>
    <li><a href="#yol-haritası">Yol Haritası</a></li>
    <li><a href="#katkıda-bulunma">Katkıda Bulunma</a></li>
    <li><a href="#lisans">Lisans</a></li>
    <li><a href="#iletişim">İletişim</a></li>
    <li><a href="#teşekkür">Teşekkür</a></li>
  </ol>
</details>

## Proje Hakkında

[![JustTubePlus Ekran Görüntüsü][product-screenshot]](https://github.com/aybrkaknc/JustTubePlus)

JustTubePlus, Catzi'nin [JustTube](https://github.com/TheCatzi/JustTube) eklentisini temel alan bir tarayıcı eklentisidir. JustTube'un sade görünümünü korur, oynatma kontrolleri ve oynatıcı araçları ekler.

Türkçe ve İngilizce arayüz, ilk kurulum sihirbazı. Analiz ve izleme yoktur.

### Özellikler

**Sade arayüz**
- Düz ve minimal tasarım; Shorts, Mix listeleri, yapay zeka özellikleri, tanıtımlar, katılma düğmeleri ve izlenen videolar gizlenebilir
- Yalnızca aramalı ana sayfa veya ana sayfa yerine Abonelikler
- Izgara görünümlü arama sonuçları ve beğenmeme sayısı
- uBlock Origin'in YouTube kurallarıyla reklam engelleme; geçen reklamlar susturulur ve karartılır
- Tema (sistem, açık veya koyu; Windows'tan bağımsız), koyu tema tonları ve kendi CSS'in
- Videonun ⋮ menüsünde İlgilenmiyorum, Kanalı önerme, Paylaş ve Bildir gizli gelir (her biri ayarlanabilir)

**Akışlar**
- Abonelikler sayfasının üstünde Reddit'in özel akışları gibi kendi akışların: her biri bir kanal grubu ve yalnızca onların videolarını, Shorts'larını ve yazılarını gösterir
- Abonelik araçları: Filtre menüsü (yeni, eski, en çok izlenen, en kısa, kanal adı; yalnızca izlenmemiş, yalnızca okunmamış, kısa videolar, Shorts'u gizle), gün başlıklı ve "Tümünü izlendi işaretle" düğmeli tek satırlık kompakt görünüm, yalnızca izledikçe azalan okunmamış sayılı kanal resimleri, hepsini arayabildiğin liste ve kanalın okunmamış videolarını Glance'te oynatan "Hepsini aç". Kanal satırı, okunmamış sayaçları, varsayılan görünüm ve sıralama ile Shorts için ayrı ayarlar var. Sıralama ve filtre şu ana kadar yüklenen videolara uygulanır.
- Çipleri sürükleyip sırala, nokta yeni video olduğunu gösterir; kanalları düzenleme penceresinden, herhangi bir videonun menüsünden veya "Abone olundu" menüsünden (kanal sayfası, video sayfası, kanal listesi) ekle

**Topluluk ve yorumlar**
- SponsorBlock: sponsor, giriş, kendi tanıtımı, abone ol hatırlatması ve bitiş bölümlerini atla, sor ya da yalnız işaretle (sen açana kadar kapalı)
- Vurgulu yorum arama; zaman damgalı, soru, kanal sahibi ve sabitlenmiş yorum süzgeçleri; uzun yorumlar kendiliğinden açılır
- Bölüm listesini gösterme veya gizleme

**Oynatma**
- Otomatik oynatmayı engelleme, sıradaki videoya geçmeme, sekmeler arasında aynı anda tek video
- Başlangıç sesi, ses artırıcı, fare tekerleğiyle ses ve hız
- Başlangıç hızı ve kalitesi; tam ekran ve oynatma listeleri için ayrı kalite
- Eski bilgisayarlar için 30 fps H.264
- Glance: kısa videolar (varsayılan 20 dakikanın altı) sayfanın üstünde bir pencerede açılır ve hemen oynar; küçük resmin üstüne gelince sessiz önizleme başlar, tıklayınca aynı saniyeden sesli devam eder. Ya da "Tuş ve tık"ı seç: herhangi bir videoya tıklarken bir tuşa (varsayılan Alt) bas. Seçtiğin sesle başlar (varsayılan %50). Pencerede ok tuşları (veya N ve B) ile sonraki ve önceki videoya geç, Daha sonra izle'ye ekle, kanalını engelle ya da köşeye sabitle (P) ve sayfada gezinirken izlemeye devam et. Video bitince Tekrar oynat ve sıradaki video çıkar; izlediklerin izleme geçmişine kaydedilir. Video oynamaya başlayınca ilk on yorum "Yorumları göster" düğmesinin arkasında, videonun yanında liste varsa "Yorumlar" sekmesinde hazır olur; oradan yorum da yazabilirsin. Bildirim zilinde tıklanan video, beğeni ya da yorum da burada açılır; ilgili yorum en üstte vurgulu gelir. Oynatma listesinden açılan videoda "Listeye dön" düğmesi bulunur.
- Kanal sayfaları: abone, video, görüntüleme ve katılma yılını gösteren kısa başlık (açıklama ve linkler Abone menüsündeki "Kanal bilgisi"nde), Videolar ve Canlı'da İzlediklerimi Gizle, Yarıda Bıraktıklarım ve Tümünü oynat; Ana Sayfa, Gönderiler, Mağaza ve Shorts sekmeleri gizlidir (her biri ayarlanabilir; Ana Sayfa gizliyken kanal Videolar'da açılır).
- Kanal içi arama: sekme satırında arama kutusu; sonuçlarda önce oynatma listeleri, sonra ızgara hâlinde videolar gelir, aranan kelime vurgulanır; Tümü / Videolar / Listeler, İzlediklerimi Gizle, Yarıda Bıraktıklarım ve Tümünü oynat bulunur.
- Liste penceresi: Oynatma listeleri sayfasında, kanal sayfalarında ve arama sonuçlarında liste, sayfanın üstünde bir ızgara olarak açılır (küçük resmine tıklamak da açar) ve izlenen videolar işaretlenir. Videolarını aynı pencerede, liste videonun yanındayken izle, ara, birden çoğunu kaldır ya da taşı (Shift+tık aralık seçer, İzlenenleri temizle izlenenleri, Hepsini sil bütün videoları onay alıp kaldırır), sürükleyerek sırala, eklenme tarihine göre diz, adını ve görünürlüğünü değiştir, indir.
- Daha sonra izle sayfası: toplam süre ve izlenen sayısı, arama, İzlenenleri temizle, Hepsini sil (10 saniye Geri al), Yönet, Geri al seçenekli tek tıkla kaldırma ve videonun yanında listeyi gösteren Glance. Beğenilen videolar sayfasında da aynısı var; orada Hepsini sil yerine Tüm beğenileri kaldır bulunur, tek tıkla kaldırma yoktur.
- Abone olunan kanallar sayfası: kompakt ızgara, her kanalda ✕ ile abonelikten çıkma (birkaç saniye geri alınabilir) ve bir soru sorulduktan sonra "Tüm aboneliklerden çık". Eklentinin tutmaya başladığı günden itibaren gördüğü tarihlerle "Yakın zamanda abone olunanlar" sıralaması.
- Çerçeve ve kenar çubuğu: üst başlık ve kenar çubuğu sayfayı çizgisiz tek çerçeve olarak sarar; simge çubuğunun üzerine gelince çubuk sayfanın üstüne açılır (kapatılabilir).

**Oynatıcı araçları** (oynatıcının dişli menüsünde)
- Ekran görüntüsü, A-B döngü, çevirme, karartma, geniş oynatıcı, resim içinde resim, açılır pencere
- Ses artırıcı ve görüntü filtreleri, oynatma listesini tersten oynatma
- Tarayıcında tutulan izleme geçmişi: İzlendi işareti, kaldığın yerden devam, küçük resimlerde İzlendi ve Daha sonra izle düğmeleri (izlenen videolarda önizleme oynamaz)
- Engel listesi: sessize alınan kelimeler, engellenen kanal ve kategoriler, gizlenen videolar ve Önerileri sıfırla düğmesi
- Klip: videonun en fazla 3 dakikasını MP4 olarak veya yalnız sesini kaydetme. Kayıt tarayıcında yapılır, bu yüzden klip süresi kadar sürer. Kaydettiğin içeriği kopyalama hakkın olduğundan emin ol.
- YouTube'un İndir'i yerine yt-dlp ile indirme: MP4 veya MP3, kalite, Türkçe ve İngilizce altyazı. Yalnız Windows; yardımcının kurulum dosyasını veya PowerShell komutlarını panel verir. Panel ilerlemeyi, hızı ve kalan süreyi gösterir. Oynatma listesinin tamamı da inebilir; yardımcı kuruluysa klipler de aynı yolla kaydedilir. Yalnızca indirme hakkın olan içeriği indir.
- Yazı tipleri: başlık, kanal adı, izlenme, açıklama ve yorumlar için bilgisayarındaki fontlar, boyut ve kalınlık; Türkçe karakter desteği simgeyle gösterilir
- Klavye kısayolları

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

### Kullanılan Teknolojiler

* [![JavaScript][JavaScript.com]][JavaScript-url]
* [![Python][Python.org]][Python-url]
* [![Node.js][Node.js]][Node-url]

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Başlarken

Yerel bir kopyayı çalıştırmak için şu adımları izle.

### Gereksinimler

* Chromium tabanlı bir tarayıcı: Chrome, Edge veya Brave. Firefox'ta çalışabilir ama yeni özellikler orada test edilmedi.
* Python, yalnızca çevirileri yeniden üretmek için
* Node.js, yalnızca reklam engelleme kurallarını güncellemek için

### Kurulum

1. [Son sürümden](https://github.com/aybrkaknc/JustTubePlus/releases/latest) Chrome zip dosyasını indirip aç ya da depoyu klonla
   ```sh
   git clone https://github.com/aybrkaknc/JustTubePlus.git
   ```
2. `chrome://extensions` adresini aç ve **Geliştirici modu**nu etkinleştir
3. **Paketlenmemiş öğe yükle**ye tıkla; açtığın klasörü ya da klondaki `extension` klasörünü seç

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Kullanım

Çeviriler `scripts/i18n.py` dosyasındadır. Bir metni değiştirdikten sonra çalıştır:

```sh
python scripts/i18n.py
```

Hiçbir reklam engelleyici her şeyi yakalamaz. Reklamlar geçmeye başlarsa kuralları güncelle ve eklentiyi yenile:

```sh
node scripts/update_adblock.mjs
```

`scripts/package.sh` zip dosyalarını `dist/` klasörüne üretir.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Yol Haritası

Önerilen özellikler ve bilinen hataların listesi için [açık issue'lara](https://github.com/aybrkaknc/JustTubePlus/issues) bak.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Katkıda Bulunma

Açık kaynak topluluğunu öğrenmek, ilham almak ve üretmek için harika bir yer yapan şey katkılardır. Yaptığın her katkı **çok değerlidir**.

Daha iyi yapacak bir önerin varsa depoyu fork'layıp pull request aç. "enhancement" etiketiyle issue da açabilirsin.

1. Projeyi fork'la
2. Özellik dalını oluştur (`git checkout -b feature/HarikaOzellik`)
3. Değişikliklerini commit'le (`git commit -m 'Ekle: harika özellik'`)
4. Dalı push'la (`git push origin feature/HarikaOzellik`)
5. Pull request aç

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Lisans

JustTubePlus, GNU Genel Kamu Lisansı v3.0 ile dağıtılan özgür bir yazılımdır. [LICENSE](LICENSE) dosyasına bak.

Catzi'nin MIT lisansıyla yayınladığı JustTube (© 2026 Catzi) üzerine kuruludur. Catzi'nin telif satırı ve lisans metni [LICENSE-JustTube-MIT](LICENSE-JustTube-MIT) dosyasında korunur.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## İletişim

Proje Bağlantısı: [https://github.com/aybrkaknc/JustTubePlus](https://github.com/aybrkaknc/JustTubePlus)

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

## Teşekkür

* Catzi'nin [JustTube](https://github.com/TheCatzi/JustTube) eklentisi
* Raymond Hill'in [uBlock Origin](https://github.com/gorhill/uBlock) eklentisi ve [uAssets](https://github.com/uBlockOrigin/uAssets) (GPL-3.0): reklam engelleme kodu ve kuralları
* [Return YouTube Dislike](https://returnyoutubedislike.com/)
* [SponsorBlock](https://sponsor.ajay.app/) bölüm verisi (CC BY-NC-SA 4.0), katkıda bulunanlara teşekkürle
* [Inter](https://rsms.me/inter/), [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) ve [Space Grotesk](https://github.com/floriankarsten/space-grotesk) (OFL-1.1): yazı tipleri

YouTube veya Google ile bağlantılı değildir.

<p align="right">(<a href="#readme-top">başa dön</a>)</p>

[forks-shield]: https://img.shields.io/github/forks/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[forks-url]: https://github.com/aybrkaknc/JustTubePlus/network/members
[stars-shield]: https://img.shields.io/github/stars/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[stars-url]: https://github.com/aybrkaknc/JustTubePlus/stargazers
[issues-shield]: https://img.shields.io/github/issues/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[issues-url]: https://github.com/aybrkaknc/JustTubePlus/issues
[license-shield]: https://img.shields.io/github/license/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[license-url]: https://github.com/aybrkaknc/JustTubePlus/blob/main/LICENSE
[product-screenshot]: images/video-player.png
[JavaScript.com]: https://img.shields.io/badge/JavaScript-323330?style=for-the-badge&logo=javascript&logoColor=F7DF1E
[JavaScript-url]: https://developer.mozilla.org/docs/Web/JavaScript
[Python.org]: https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white
[Python-url]: https://www.python.org/
[Node.js]: https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white
[Node-url]: https://nodejs.org/
