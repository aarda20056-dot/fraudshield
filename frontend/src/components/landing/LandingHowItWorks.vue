<template>
  <section id="nasil" class="sec how">
    <div class="wrap">
      <span class="mono eyebrow rv">Nasıl çalışır</span>
      <h2 class="h2 rv">Bir mesaj, <em>beş adım.</em></h2>
      <p class="lead rv">“Kontrol Et” düğmesine bastığınızda mesaj sırayla şu adımlardan geçer.</p>
      <div class="tour">
        <div class="tour-v" aria-hidden="true">
          <div class="tv">
            <div class="tv-h mono">
              <span>SMS · +90 555 000 01 23</span
              ><span class="sample-tag">Örnek · demo verisi</span>
            </div>
            <p class="tv-msg">
              Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır. Kimliğinizi
              doğrulamak için <u>guvenli-giris.example/dogrula</u> adresine girip
              <mark>şifrenizi</mark> giriniz. <mark>Acil!</mark>
            </p>
            <div class="tv-stage">
              <div class="tv-p on">
                <span class="mono"><span>Sınıflandırma</span><span>41 ms</span></span>
                <div class="tv-lab">
                  <span>Normal</span><span>Reklam</span><span class="hit">Dolandırıcılık</span>
                </div>
                <div class="tv-score">
                  <b>92</b><small>/ 100 risk puanı</small><i><em></em></i>
                </div>
              </div>
              <div class="tv-p">
                <span class="mono"><span>Link kontrolü</span><span>212 ms</span></span>
                <div class="rowx">
                  <em class="mono">1</em><b>Kara Liste</b
                  ><span class="vd vd-unknown">Kayıt yok</span>
                </div>
                <div class="rowx">
                  <em class="mono">2</em><b>Önbellek</b><span class="vd vd-unknown">Kayıt yok</span>
                </div>
                <div class="rowx">
                  <em class="mono">3</em><b>Google Safe Browsing</b
                  ><span class="vd vd-malicious">Tehlikeli</span>
                </div>
              </div>
              <div class="tv-p">
                <span class="mono"><span>İhbarlı numara sorgusu</span><span>3 ms</span></span>
                <div class="rowx">
                  <svg class="i" aria-hidden="true"><use href="#i-flag" /></svg
                  ><b>+90 555 000 01 23</b><span class="vd vd-unknown">Sorgulandı</span>
                </div>
                <p class="tv-note">Gönderenin numarası ihbar kayıtlarında aranır.</p>
              </div>
              <div class="tv-p">
                <span class="mono"><span>Kayıt</span><span>9 ms</span></span>
                <div class="rowx rs-high">
                  <span class="sc">92</span>
                  <div class="tv-rec">
                    <b>Sayın müşterimiz, hesabınız güvenlik nedeniyle…</b
                    ><small>SMS · 9 Ara · 09:15</small>
                  </div>
                  <svg class="i" style="color: var(--green-700)" aria-hidden="true">
                    <use href="#i-check" />
                  </svg>
                </div>
                <p class="tv-note">Sonuç Geçmiş ekranına yazıldı.</p>
              </div>
              <div class="tv-p">
                <span class="mono"><span>Bildirim</span><span>27 ms</span></span>
                <div class="fam">
                  <span class="ava">AD</span>
                  <div><b>Ayşe Demir</b><small>Korunan Üye</small></div>
                  <span class="ln"></span>
                  <div style="text-align: right">
                    <b>Mehmet Demir</b><small>Koruyucu (Aile)</small>
                  </div>
                  <span class="ava g">MD</span>
                </div>
                <div class="notif">
                  <b>Yüksek Riskli Mesaj Tespit Edildi</b
                  ><small>E-posta ve uygulama içi bildirim</small>
                </div>
              </div>
            </div>
            <div class="tv-bar"><i class="on"></i><i></i><i></i><i></i><i></i></div>
          </div>
        </div>
        <ol class="tour-s">
          <li class="on">
            <h3>Sınıflandırma</h3>
            <p>Model mesajı Normal, Reklam ya da Dolandırıcılık olarak etiketler ve puanlar.</p>
            <code>ml-service · gRPC</code>
          </li>
          <li>
            <h3>Link kontrolü</h3>
            <p>Mesajdaki bağlantılar kara liste, önbellek ve Safe Browsing ile denetlenir.</p>
            <code>link-check · REST</code>
          </li>
          <li>
            <h3>İhbarlı numara</h3>
            <p>Gönderen daha önce ihbar edilmiş mi diye sorgulanır.</p>
            <code>MongoDB</code>
          </li>
          <li>
            <h3>Kayıt</h3>
            <p>Sonuç geçmişinize yazılır; istediğiniz zaman geri dönersiniz.</p>
            <code>gateway · REST</code>
          </li>
          <li>
            <h3>Bildirim</h3>
            <p>Risk yüksekse aile koruyucularınıza haber gider.</p>
            <code>notification</code>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>
