<script setup>
defineProps({
  light: { type: Boolean, default: false },
})
const emit = defineEmits(['toggle-theme'])
</script>

<template>
  <a class="bar" href="#sss"
    >SOA ve NoSQL derslerinin ortak dönem projesidir. Ücretsizdir, reklam içermez.<svg
      class="i"
      aria-hidden="true"
    >
      <use href="#i-arrow" /></svg
  ></a>
  <header class="nav">
    <div class="nav-pill">
      <a class="brand" href="#ust"
        ><svg aria-hidden="true"><use href="#logo" /></svg>Dolandırıcılık Kalkanı</a
      >
      <nav class="nav-links" aria-label="Bölümler">
        <a href="#dene">Deneyin</a><a href="#ozellikler">Özellikler</a
        ><a href="#nasil">Nasıl çalışır</a><a href="#sss">Sorular</a>
      </nav>
      <div class="nav-cta">
        <button
          class="thm"
          type="button"
          :aria-label="light ? 'Koyu temaya geç' : 'Açık temaya geç'"
          @click="emit('toggle-theme')"
        >
          <svg class="i sun" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path
              d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
            /></svg
          ><svg class="i moon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
          </svg>
        </button>
        <RouterLink class="nav-in" to="/login">Giriş yap</RouterLink>
        <RouterLink class="btn btn-main" to="/login"
          >Panele gir <svg class="i arw" aria-hidden="true"><use href="#i-arrow" /></svg
        ></RouterLink>
      </div>
    </div>
  </header>
</template>
