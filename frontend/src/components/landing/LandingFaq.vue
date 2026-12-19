<script setup>
import { ref } from 'vue'

const QUESTIONS = [
  {
    q: 'Dolandırıcılık Kalkanı nedir?',
    a: 'Türkçe SMS ve mesajlardaki dolandırıcılık girişimlerini yapay zekâ ile tespit eden, kullanıcıyı ve ailesini uyaran bir sistemdir. SOA ve NoSQL derslerinin ortak dönem projesi olarak geliştirildi.',
  },
  {
    q: 'Hangi mesajları kontrol edebilirim?',
    a: 'SMS, WhatsApp ve e-posta mesajlarını. Mesaj metnini panele yapıştırırsınız; bir mesaj en fazla 2000 karakter olabilir. Gönderen numarayı ya da adresi eklemek isteğe bağlıdır.',
  },
  {
    q: 'İhbar ettiğim mesaj gerçekten bir kuruma gidiyor mu?',
    a: 'Hayır. Bu bir ders projesidir, ihbar gerçek bir kuruma iletilmez. İhbar akışı, kurum servisini taklit eden bir simülasyon üzerinde çalışır.',
  },
  {
    q: 'Ailem mesajlarımı görebilir mi?',
    a: "Mesaj metni kişisel veri içerir; paylaşım varsayılan olarak kapalıdır. Kapalıyken aile koruyucularınız yalnızca risk puanını ve uyarıyı görür. Dilerseniz Ayarlar'dan mesaj metni paylaşımını açabilirsiniz.",
  },
  {
    q: 'Sonuç yanlışsa ne yapabilirim?',
    a: 'Her sonucun altında “Bu sonuç yanlış” düğmesi vardır. Sizce doğru etiketi seçip gönderirsiniz; geri bildiriminiz yönetici tarafından incelenir.',
  },
  {
    q: 'Küçük yazıları okumakta zorlanıyorum.',
    a: 'Panelde büyük yazı kipi vardır. Açtığınızda bütün ekranlardaki yazılar büyür; tercih cihazınızda saklanır.',
  },
]

// Aynı anda tek soru açık kalır; ilk soru açık gelir.
const openIndex = ref(0)

function onToggle(index, event) {
  if (event.target.open) openIndex.value = index
  else if (openIndex.value === index) openIndex.value = -1
}
</script>

<template>
  <section id="sss" class="sec">
    <div class="wrap faq">
      <div>
        <span class="mono eyebrow rv">Sorular</span>
        <h2 class="h2 rv">Merak <em>edilenler.</em></h2>
      </div>
      <div class="rv">
        <details
          v-for="(item, i) in QUESTIONS"
          :key="item.q"
          :open="openIndex === i"
          @toggle="onToggle(i, $event)"
        >
          <summary>
            {{ item.q }}<svg class="i" aria-hidden="true"><use href="#i-down" /></svg>
          </summary>
          <p>{{ item.a }}</p>
        </details>
      </div>
    </div>
  </section>
</template>
