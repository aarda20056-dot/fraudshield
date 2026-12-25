<script setup>
import { ref } from 'vue'

const largeText = ref(false)
</script>

<template>
  <section id="ozellikler" class="sec" style="padding-top: 0">
    <div class="wrap">
      <span class="mono eyebrow rv">Panelin içi</span>
      <h2 class="h2 rv">Bir risk puanından <em>fazlası.</em></h2>
      <p class="lead rv">
        Panel yalnızca “tehlikeli” demekle kalmaz; nedenini, bağlantının durumunu ve sonraki adımı
        da gösterir.
      </p>

      <div class="bento">
        <article class="cell w7 rv">
          <span class="mono tag">Mesaj Kontrol</span>
          <h3>Neye takıldığını metnin üzerinde gösterir</h3>
          <p>
            Şüpheli ifadeler işaretlenir ve hangi dolandırıcılık kalıbına girdiği yanında yazar.
          </p>
          <div class="ui">
            <p class="rs-msg">
              Tebrikler! Çekilişimizden 25.000 TL <mark>ödül kazandınız</mark>. Hemen teslim almak
              için onay kodunuzu ve <mark>IBAN</mark> bilginizi paylaşın.
            </p>
            <div class="legend">
              <span class="chip"><i></i>Aciliyet Baskısı</span
              ><span class="chip"><i></i>Şifre / Kod Talebi</span
              ><span class="chip"><i></i>Sahte Ödül / Çekiliş</span
              ><span class="chip"><i></i>Kurum Taklidi</span
              ><span class="chip"><i></i>Şüpheli Bağlantı</span
              ><span class="chip"><i></i>Para / IBAN Talebi</span>
            </div>
          </div>
        </article>
        <article class="cell w5 rv" style="--d: 1">
          <span class="mono tag">Link kontrolü</span>
          <h3>Bağlantıya sizin yerinize bakar</h3>
          <p>Mesajdaki adres sırayla üç kaynakta aranır.</p>
          <div class="ui">
            <div class="rowx">
              <em class="mono">1</em><b>Kara Liste</b><span class="vd vd-unknown">Kayıt yok</span>
            </div>
            <div class="rowx">
              <em class="mono">2</em><b>Önbellek</b><span class="vd vd-unknown">Kayıt yok</span>
            </div>
            <div class="rowx">
              <em class="mono">3</em><b>Google Safe Browsing</b
              ><span class="vd vd-malicious">Tehlikeli</span>
            </div>
          </div>
        </article>
        <article class="cell w5 rv">
          <span class="mono tag">Ailem</span>
          <h3>Risk yüksekse koruyucunuz da öğrenir</h3>
          <p>Güvendiğiniz bir yakınınızı koruyucu olarak davet edersiniz.</p>
          <div class="ui">
            <div class="fam">
              <span class="ava">AD</span>
              <div><b>Ayşe Demir</b><small>Korunan Üye</small></div>
              <span class="ln"></span>
              <div style="text-align: right"><b>Mehmet Demir</b><small>Koruyucu (Aile)</small></div>
              <span class="ava g">MD</span>
            </div>
            <div class="notif">
              <b>Yüksek Riskli Mesaj Tespit Edildi</b
              ><small
                >E-posta ve uygulama içi bildirim · Mesaj metni, siz izin vermedikçe
                paylaşılmaz</small
              >
            </div>
          </div>
        </article>
        <article class="cell w7 rv" style="--d: 1">
          <span class="mono tag">İhbarlarım</span>
          <h3>İhbarın nerede olduğunu adım adım izlersiniz</h3>
          <p>Riskli mesajı tek düğmeyle ihbar eder, durumunu panelden takip edersiniz.</p>
          <div class="ui">
            <div class="steps4">
              <div class="d">Beklemede</div>
              <div class="d">Kuruma İletildi</div>
              <div class="c">İnceleniyor</div>
              <div>Sonuçlandı</div>
            </div>
            <p class="warnline">
              <svg class="i" aria-hidden="true"><use href="#i-warn" /></svg>Bu bir ders projesidir,
              ihbar gerçek bir kuruma iletilmez.
            </p>
          </div>
        </article>
        <article class="cell w7 rv">
          <span class="mono tag">Öğren</span>
          <h3>Aynı tuzağa ikinci kez düşmeyin</h3>
          <p>Her sonuçtan o dolandırıcılık türünü anlatan kısa rehbere geçebilirsiniz.</p>
          <div class="ui">
            <div class="art">
              <svg class="i" aria-hidden="true"><use href="#i-book" /></svg>Şifrenizi isteyen
              mesajlara dikkat
            </div>
            <div class="art">
              <svg class="i" aria-hidden="true"><use href="#i-book" /></svg>Sahte kargo ve gümrük
              ücreti tuzakları
            </div>
            <div class="art">
              <svg class="i" aria-hidden="true"><use href="#i-book" /></svg>Savcılık ve icra tehdidi
              içeren sahte mesajlar
            </div>
          </div>
        </article>
        <article class="cell w5 rv" style="--d: 1">
          <span class="mono tag">Ayarlar</span>
          <h3>Büyük yazı, tek dokunuşla</h3>
          <p>Panel büyük düğmeler ve okunaklı yazıyla tasarlandı.</p>
          <div class="ui">
            <div class="big" :class="{ on: largeText }"><p>Bu mesaj güvenli görünüyor.</p></div>
            <button
              class="sw"
              type="button"
              :aria-pressed="largeText"
              @click="largeText = !largeText"
            >
              <i></i>Büyük yazı kipini deneyin
            </button>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>
