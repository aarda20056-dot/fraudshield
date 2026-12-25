<template>
  <footer class="foot">
    <div class="wrap">
      <div class="foot-g">
        <div>
          <a class="brand" href="#ust"
            ><svg aria-hidden="true"><use href="#logo" /></svg>Dolandırıcılık Kalkanı</a
          >
          <p style="margin-top: 0.8rem; max-width: 26rem">
            Türkçe mesajlardaki dolandırıcılık girişimlerini tespit eden, kullanıcıyı ve ailesini
            uyaran ders projesi.
          </p>
        </div>
        <nav aria-label="Alt bağlantılar">
          <a href="#dene">Deneyin</a><a href="#ozellikler">Özellikler</a
          ><a href="#nasil">Nasıl çalışır</a><a href="#sss">Sorular</a
          ><RouterLink to="/login">Giriş yap</RouterLink>
        </nav>
      </div>
      <div class="word" aria-hidden="true" data-t="KALKAN">KALKAN</div>
    </div>
    <div class="scene">
      <svg
        id="scene"
        viewBox="0 -260 1600 1020"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="scSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#090802" />
            <stop offset=".3" stop-color="#090802" />
            <stop offset=".58" stop-color="#0a1614" />
            <stop offset=".82" stop-color="#153a34" />
            <stop offset="1" stop-color="#2a6258" />
          </linearGradient>
          <radialGradient id="scGlow">
            <stop offset="0" stop-color="#c2eae0" stop-opacity=".6" />
            <stop offset=".45" stop-color="#c2eae0" stop-opacity=".16" />
            <stop offset="1" stop-color="#c2eae0" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="scHaze" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#2a6258" stop-opacity="0" />
            <stop offset="1" stop-color="#3b8273" stop-opacity=".55" />
          </linearGradient>
          <linearGradient id="scGround" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#1f4f46" />
            <stop offset=".3" stop-color="#10302a" />
            <stop offset="1" stop-color="#07120f" />
          </linearGradient>
          <linearGradient id="scBody" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#eafaf5" />
            <stop offset=".5" stop-color="#c2eae0" />
            <stop offset="1" stop-color="#86c4b5" />
          </linearGradient>
          <linearGradient id="scWood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#dd9a5e" />
            <stop offset="1" stop-color="#a9683a" />
          </linearGradient>
          <linearGradient id="scTrunk" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stop-color="#0c0a07" />
            <stop offset=".6" stop-color="#211a13" />
            <stop offset="1" stop-color="#3b2e22" />
          </linearGradient>
          <filter id="scSoft" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="16" />
          </filter>
          <path
            id="scTree"
            d="M95 760C120 640 150 560 170 470C185 400 150 330 110 270L150 250C190 300 215 340 232 380C250 330 300 280 360 250L384 282C320 320 280 380 268 450C255 540 262 650 300 760Z"
          />
        </defs>
        <rect y="-260" width="1600" height="1020" fill="url(#scSky)" />
        <g id="scStars"></g>
        <ellipse cx="800" cy="570" rx="640" ry="340" fill="url(#scGlow)" />
        <g id="scCity"></g>
        <rect y="440" width="1600" height="180" fill="url(#scHaze)" />
        <g filter="url(#scSoft)">
          <ellipse cx="300" cy="570" rx="290" ry="120" fill="#2a6a5d" />
          <ellipse cx="1300" cy="572" rx="300" ry="124" fill="#2a6a5d" />
          <ellipse cx="560" cy="604" rx="170" ry="64" fill="#1e4f45" />
          <ellipse cx="1060" cy="606" rx="180" ry="62" fill="#1e4f45" />
        </g>
        <path
          d="M0 614C300 592 520 602 800 606C1080 610 1320 594 1600 614V760H0Z"
          fill="url(#scGround)"
        />
        <g id="scGrass"></g>
        <use href="#scTree" fill="url(#scTrunk)" />
        <use href="#scTree" fill="url(#scTrunk)" transform="translate(1600 0) scale(-1 1)" />
        <g id="scCanopy"></g>

        <!-- bank -->
        <ellipse cx="800" cy="704" rx="340" ry="16" fill="#000" opacity=".4" />
        <g fill="#13100d">
          <rect x="556" y="452" width="13" height="244" rx="3" />
          <rect x="1031" y="452" width="13" height="244" rx="3" />
          <rect x="556" y="664" width="488" height="7" rx="3" />
        </g>
        <g fill="url(#scWood)">
          <rect x="538" y="460" width="524" height="27" rx="5" />
          <rect x="538" y="495" width="524" height="27" rx="5" />
          <rect x="538" y="530" width="524" height="27" rx="5" />
        </g>
        <g fill="#7a4725" opacity=".55">
          <rect x="538" y="482" width="524" height="5" rx="2" />
          <rect x="538" y="517" width="524" height="5" rx="2" />
          <rect x="538" y="552" width="524" height="5" rx="2" />
        </g>
        <rect x="518" y="572" width="564" height="20" rx="6" fill="#e6a66b" />
        <rect x="518" y="588" width="564" height="13" rx="5" fill="#9a5f35" />
        <g fill="none" stroke="#13100d" stroke-width="10" stroke-linecap="round">
          <path d="M552 574v-34q0-24-22-24" />
          <path d="M1048 574v-34q0-24 22-24" />
        </g>

        <!-- kalkan karakteri -->
        <g transform="translate(720 396)">
          <g class="sc-leg">
            <rect x="44" y="156" width="27" height="56" rx="13.500" fill="#9fd2c5" />
            <ellipse cx="59" cy="216" rx="19" ry="11" fill="#74b3a4" />
          </g>
          <g class="sc-leg b">
            <rect x="89" y="156" width="27" height="56" rx="13.500" fill="#9fd2c5" />
            <ellipse cx="104" cy="216" rx="19" ry="11" fill="#74b3a4" />
          </g>
          <g class="sc-body">
            <path
              d="M12 96C-10 112 -14 150 -6 172"
              stroke="#a9dbd0"
              stroke-width="20"
              stroke-linecap="round"
              fill="none"
            />
            <path
              d="M148 96C170 112 174 150 166 172"
              stroke="#8fc9bb"
              stroke-width="20"
              stroke-linecap="round"
              fill="none"
            />
            <path
              d="M80 6C104 24 130 32 154 34V98C154 150 118 172 80 176C42 172 6 150 6 98V34C30 32 56 24 80 6Z"
              fill="url(#scBody)"
            />
            <path
              d="M80 18C100 32 122 40 143 43"
              stroke="#fff"
              stroke-opacity=".55"
              stroke-width="3"
              stroke-linecap="round"
              fill="none"
            />
            <ellipse cx="38" cy="106" rx="11" ry="6.500" fill="#ff6a52" opacity=".3" />
            <ellipse cx="122" cy="106" rx="11" ry="6.500" fill="#ff6a52" opacity=".3" />
            <ellipse class="sc-eye" cx="56" cy="84" rx="9" ry="11.500" fill="#0b1a17" />
            <ellipse class="sc-eye" cx="104" cy="84" rx="9" ry="11.500" fill="#0b1a17" />
            <circle cx="59.500" cy="79.500" r="3.200" fill="#fff" />
            <circle cx="107.500" cy="79.500" r="3.200" fill="#fff" />
            <path
              d="M65 108Q80 121 95 108"
              stroke="#0b1a17"
              stroke-width="4"
              stroke-linecap="round"
              fill="none"
            />
          </g>
        </g>
        <g transform="translate(884 306)">
          <g class="sc-bubble">
            <path
              transform="scale(4.6) translate(-12.500 -11.500)"
              fill="#e8cb2c"
              d="M12.500 14.500a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-4.300l-4.200 3.600v-3.600h-.5a3 3 0 0 1-3-3z"
            />
            <path
              d="M20 27l10 10 20-21"
              stroke="#1a1500"
              stroke-width="6.500"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            />
          </g>
        </g>
        <g id="scPetals"></g>
      </svg>
      <p class="mono scene-cap">SOA + NoSQL dönem projesi · 2026</p>
    </div>
  </footer>
</template>
