<template>
  <section id="ust" class="hero">
    <div class="dive">
      <div class="dive-pin">
        <canvas id="hole" role="presentation"></canvas>
        <div class="grain" aria-hidden="true"></div>
        <div class="anno a-tl mono" aria-hidden="true">
          ml-service · gRPC<br />link-check · REST<br />gateway · REST<br />notification
        </div>
        <div class="anno a-tr mono" aria-hidden="true">
          Risk puanı 0–100<br />6 kategori · 5 adım · 3 kanal
        </div>
        <div class="anno a-bl mono" aria-hidden="true">
          Normal · Reklam · Dolandırıcılık<br />SMS · WhatsApp · E-posta
        </div>
        <div class="anno a-br mono" aria-hidden="true">
          Kara liste · Önbellek<br />Google Safe Browsing
        </div>
        <div class="hero-copy">
          <div class="hero-mark" aria-hidden="true">
            <svg aria-hidden="true"><use href="#logo" /></svg>Dolandırıcılık Kalkanı
          </div>
          <span class="mono eyebrow">Türkçe mesajlar için dolandırıcılık kontrolü</span>
          <h1>Tıklamadan önce<br /><span class="hl">buraya yapıştırın</span></h1>
          <p class="lead">
            Şüphelendiğiniz SMS, WhatsApp ya da e-posta mesajını yapıştırın. Dolandırıcılık Kalkanı
            mesajı sınıflandırır, içindeki bağlantıyı kontrol eder ve risk yüksekse ailenize haber
            verir.
          </p>
          <div class="hero-cta">
            <RouterLink class="btn btn-main" to="/login"
              >Mesaj kontrol et <svg class="i arw" aria-hidden="true"><use href="#i-arrow" /></svg
            ></RouterLink>
            <a class="btn btn-ghost" href="#dene">Önce örnekle deneyin</a>
          </div>
          <div class="channels mono">
            <em>Kanal</em><span>SMS</span><span>WhatsApp</span><span>E-posta</span>
          </div>
        </div>
      </div>
    </div>
    <div class="wrap hero-stage">
      <div class="stage" aria-hidden="true">
        <svg class="rings" viewBox="-60 -40 520 520" aria-hidden="true">
          <path
            d="M200 20c46 34 93 49 145 52v123c0 88-56 144-145 175-89-31-145-87-145-175V72c52-3 99-18 145-52Z"
          />
          <path
            d="M200 -22c58 42 116 60 180 64v153c0 108-70 178-180 216C90 373 20 303 20 195V42c64-4 122-22 180-64Z"
          />
          <path
            d="M200 -64c70 50 139 71 215 76v183c0 128-83 212-215 257C68 407-15 323-15 195V12c76-5 145-26 215-76Z"
          />
        </svg>
        <div class="phone">
          <div class="ph">
            <div class="ph-st">
              <span>9:41</span><i></i
              ><svg viewBox="0 0 62 15" fill="#141A28" aria-hidden="true">
                <rect x="0" y="9" width="3" height="6" rx="1" />
                <rect x="5" y="6" width="3" height="9" rx="1" />
                <rect x="10" y="3" width="3" height="12" rx="1" />
                <rect x="15" y="0" width="3" height="15" rx="1" />
                <rect
                  x="36"
                  y="1.500"
                  width="22"
                  height="12"
                  rx="3.500"
                  fill="none"
                  stroke="#141A28"
                  stroke-width="1.300"
                />
                <rect x="38" y="3.500" width="15" height="8" rx="2" />
              </svg>
            </div>
            <div class="ph-hd">
              <em class="ph-tag">Örnek</em>
              <b>?</b><span>+90 555 000 01 23</span><small>SMS · Kayıtlı olmayan numara</small>
            </div>
            <div class="ph-th">
              <time>Bugün 09:15</time>
              <p class="bub">
                Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınmıştır. Kimliğinizi
                doğrulamak için <mark class="l">guvenli-giris.example/dogrula</mark> adresine girip
                <mark>şifrenizi</mark> giriniz. <mark>Acil!</mark><span class="scan"></span>
              </p>
              <div class="ph-ver">
                <svg class="i" aria-hidden="true"><use href="#i-alert" /></svg>
                <div>Yüksek Risk · 92 / 100<small>Dolandırıcılık şüphesi yüksek</small></div>
              </div>
            </div>
            <div class="ph-in">Mesaj</div>
          </div>
        </div>
        <div class="float f1">
          <span class="ic"
            ><svg class="i" aria-hidden="true"><use href="#i-warn" /></svg
          ></span>
          <div><b>Şifre / Kod Talebi</b><small>“şifrenizi” ifadesi işaretlendi</small></div>
        </div>
        <div class="float f2">
          <span class="ic"
            ><svg class="i" aria-hidden="true"><use href="#i-link" /></svg
          ></span>
          <div><b>Bağlantı: Tehlikeli</b><small>Google Safe Browsing</small></div>
        </div>
        <div class="float f3">
          <span class="ic"
            ><svg class="i" aria-hidden="true"><use href="#i-users" /></svg
          ></span>
          <div><b>Ailenize haber verildi</b><small>Koruyucu: Mehmet Demir</small></div>
        </div>
      </div>
    </div>

    <div class="wrap" style="margin-top: clamp(2.5rem, 5vw, 4.5rem)">
      <div class="band rv">
        <div>
          <b><span data-count="3">3</span><sub>kanal</sub></b
          ><span>SMS, WhatsApp ve e-posta</span>
        </div>
        <div>
          <b><span data-count="6">6</span><sub>kategori</sub></b
          ><span>Aciliyet baskısından IBAN talebine</span>
        </div>
        <div>
          <b><span data-count="5">5</span><sub>adım</sub></b
          ><span>Sınıflandırmadan aile bildirimine</span>
        </div>
        <div>
          <b>0–<span data-count="100">100</span></b
          ><span>Her mesaja tek bir risk puanı</span>
        </div>
      </div>
    </div>
  </section>
</template>
