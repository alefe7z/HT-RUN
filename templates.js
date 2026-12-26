const TEMPLATES = [
  { label: 'Página em branco', name: 'pagina.html', html: `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Nova página</title>
  <style>
    body {
      margin: 2rem;
      font-family: system-ui, sans-serif;
    }
  </style>
</head>
<body>
  <h1>Olá, mundo</h1>

  <script>
    console.log('Pronto');
  </script>
</body>
</html>
` },
  { label: 'Página responsiva', name: 'cafeteria.html', html: `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Café da Serra</title>
  <style>
    :root {
      --cereja: #b3202c;
      --creme: #ffe9d2;
      --torra: #2b1410;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--cereja);
      color: var(--creme);
      font: 17px/1.5 system-ui, sans-serif;
    }
    main {
      display: grid;
      gap: 2rem;
      padding: 2rem;
      max-width: 1000px;
      margin: auto;
    }
    h1 {
      margin: 0 0 1rem;
      font-size: clamp(2.4rem, 8vw, 4.5rem);
      line-height: 1;
    }
    .xicara { width: 100%; max-width: 380px; margin: auto; }
    .vapor { animation: subir 3s ease-in-out infinite alternate; }
    @keyframes subir { to { transform: translateY(-10px); opacity: .4; } }
    button {
      padding: .8rem 1.4rem;
      border: 0;
      border-radius: 99px;
      background: var(--creme);
      color: var(--torra);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    /* Arraste a régua acima para ver a mudança em 640 px */
    @media (min-width: 640px) {
      main { grid-template-columns: 1fr 1fr; align-items: center; min-height: 100vh; }
    }
  </style>
</head>
<body>
  <main>
    <section>
      <h1>Café da Serra</h1>
      <p>Grãos torrados toda manhã e servidos até acabar.</p>
      <button id="pedir">Pedir um café</button>
      <p id="total" aria-live="polite">Nenhum pedido ainda</p>
    </section>

    <svg class="xicara" viewBox="0 0 300 260" role="img" aria-label="Xícara de café">
      <g class="vapor" fill="none" stroke="#ffe9d2" stroke-width="7" stroke-linecap="round">
        <path d="M115 78q-14-18 0-34t0-34"/>
        <path d="M155 78q-14-18 0-34t0-34"/>
      </g>
      <ellipse cx="140" cy="236" rx="125" ry="16" fill="#2b1410"/>
      <path d="M215 120h18a32 32 0 0 1 0 64h-26" fill="none" stroke="#ffe9d2" stroke-width="16"/>
      <path d="M52 100h176c0 82-30 126-88 126S52 182 52 100z" fill="#ffe9d2"/>
      <path d="M180 100h48c0 82-30 126-88 126 34-22 44-68 40-126z" fill="#eec7a0"/>
      <ellipse cx="140" cy="100" rx="88" ry="17" fill="#2b1410"/>
    </svg>
  </main>

  <script>
    let pedidos = 0;
    document.querySelector('#pedir').addEventListener('click', () => {
      pedidos++;
      document.querySelector('#total').textContent =
        pedidos === 1 ? '1 café a caminho' : pedidos + ' cafés a caminho';
      console.log('Pedidos:', pedidos);
    });
  </script>
</body>
</html>
` },
  { label: 'Animação em canvas', name: 'canvas.html', html: `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Ondas</title>
  <style>
    html, body { margin: 0; height: 100%; overflow: hidden; background: #0d3b66; }
    canvas { display: block; }
  </style>
</head>
<body>
  <canvas id="mar"></canvas>
  <script>
    const canvas = document.querySelector('#mar');
    const ctx = canvas.getContext('2d');
    const cores = ['#1b6ca8', '#2a9dc4', '#6fd0d6', '#f4f1de'];

    function ajustar() {
      canvas.width = innerWidth;
      canvas.height = innerHeight;
    }
    addEventListener('resize', ajustar);
    ajustar();

    function desenhar(t) {
      const { width: w, height: h } = canvas;
      ctx.clearRect(0, 0, w, h);
      cores.forEach((cor, i) => {
        ctx.fillStyle = cor;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 8; x += 8) {
          const y = h * (0.35 + i * 0.16) + Math.sin(x / (90 + i * 20) + t / (900 - i * 120)) * 22;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.fill();
      });
      requestAnimationFrame(desenhar);
    }
    requestAnimationFrame(desenhar);
  </script>
</body>
</html>
` }
];
