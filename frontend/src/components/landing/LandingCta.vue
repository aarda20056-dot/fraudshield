<template>
  <section class="wrap">
    <div class="cta">
      <svg class="sh" viewBox="0 0 400 440" aria-hidden="true">
        <use href="#ring" />
        <use href="#ring" transform="translate(40 44) scale(.8)" />
        <use href="#ring" transform="translate(80 88) scale(.6)" />
      </svg>
      <div class="anno a-tl mono" aria-hidden="true">Hesap · 1 dakika</div>
      <div class="anno a-tr mono" aria-hidden="true">Ücretsiz · reklamsız</div>
      <h2>Şüphelendiğiniz an, önce buraya yapıştırın.</h2>
      <p>Hesap açmak bir dakika sürer. İlk mesajınızı hemen kontrol edebilirsiniz.</p>
      <div class="hero-cta" style="margin: 0">
        <RouterLink class="btn btn-main" to="/login"
          >Panele gir <svg class="i arw" aria-hidden="true"><use href="#i-arrow" /></svg
        ></RouterLink>
        <RouterLink class="btn btn-ghost" to="/register">Hesap aç</RouterLink>
      </div>
    </div>
  </section>
</template>
