/**
 * QuackPool PRO - Solar System Orbital Engine & Telemetry Client
 * Museum-quality Solar System Visualizer with Keplerian orbits,
 * planetary shaders, solar corona flares, and real-time WebSocket telemetry.
 */

(function () {
  // DOM Elements
  const canvas = document.getElementById('orbitalCanvas');
  const ctx = canvas.getContext('2d');
  const tooltip = document.getElementById('nodeTooltip');
  const statReady = document.getElementById('statReady');
  const statTotal = document.getElementById('statTotal');
  const statRequests = document.getElementById('statRequests');
  const modeSelector = document.getElementById('modeSelector');
  const btnSendTest = document.getElementById('btnSendTest');
  const ipBadge = document.getElementById('ipBadge');
  const consoleFeed = document.getElementById('consoleFeed');
  const btnOpenAccounts = document.getElementById('btnOpenAccounts');
  const accountsModal = document.getElementById('accountsModal');
  const btnCloseModal = document.getElementById('btnCloseModal');
  const btnAddAccount = document.getElementById('btnAddAccount');
  const accountsTableBody = document.getElementById('accountsTableBody');

  // State
  let accounts = [];
  let currentMode = 'round-robin';
  let activePhotons = []; // particle beams traveling between Sun and Planets
  let hoveredNodeId = null;
  let ws = null;
  let epochTime = 0;

  // Starfield & Cosmic Dust
  let stars = [];
  let nebulae = [];

  // Celestial Planetary Presets
  const PLANET_PRESETS = [
    {
      name: 'Hermes (Mercury)',
      class: 'TERRESTRIAL ROCK',
      radius: 18,
      distance: 130,
      speed: 0.45,
      colors: ['#cbd5e1', '#64748b', '#334155'],
      hasRings: false
    },
    {
      name: 'Aphrodite (Venus)',
      class: 'DENSE ATMOSPHERE',
      radius: 22,
      distance: 185,
      speed: 0.35,
      colors: ['#fef08a', '#eab308', '#854d0e'],
      hasRings: false
    },
    {
      name: 'Terra (Earth)',
      class: 'OCEANIC HABITABLE',
      radius: 25,
      distance: 245,
      speed: 0.28,
      colors: ['#38bdf8', '#0284c7', '#0369a1'],
      hasRings: false,
      hasClouds: true
    },
    {
      name: 'Ares (Mars)',
      class: 'FERRIC RED DESERT',
      radius: 20,
      distance: 305,
      speed: 0.22,
      colors: ['#f87171', '#dc2626', '#7f1d1d'],
      hasRings: false
    },
    {
      name: 'Zeus (Jupiter)',
      class: 'GAS GIANT',
      radius: 34,
      distance: 375,
      speed: 0.16,
      colors: ['#fed7aa', '#ea580c', '#9a3412'],
      hasBands: true
    },
    {
      name: 'Kronos (Saturn)',
      class: 'RINGED GAS GIANT',
      radius: 30,
      distance: 445,
      speed: 0.12,
      colors: ['#fef3c7', '#d97706', '#78350f'],
      hasRings: true
    },
    {
      name: 'Ouranos (Uranus)',
      class: 'CYAN ICE GIANT',
      radius: 24,
      distance: 510,
      speed: 0.09,
      colors: ['#67e8f9', '#0891b2', '#164e63'],
      hasRings: true
    },
    {
      name: 'Poseidon (Neptune)',
      class: 'AZURE ICE STORM',
      radius: 24,
      distance: 570,
      speed: 0.07,
      colors: ['#818cf8', '#4338ca', '#312e81'],
      hasRings: false
    }
  ];

  // Canvas Dimensions
  let width = 0;
  let height = 0;
  let centerX = 0;
  let centerY = 0;

  function initStarfield() {
    stars = [];
    const count = Math.min(220, Math.floor((width * height) / 4500));
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        size: Math.random() < 0.85 ? Math.random() * 1.2 + 0.3 : Math.random() * 2 + 1.2,
        baseAlpha: Math.random() * 0.7 + 0.2,
        twinkleSpeed: Math.random() * 2 + 0.5,
        twinklePhase: Math.random() * Math.PI * 2
      });
    }

    // Ambient Nebula Dust Centers
    nebulae = [
      { x: width * 0.25, y: height * 0.3, r: 240, color: 'rgba(56, 189, 248, 0.02)' },
      { x: width * 0.75, y: height * 0.7, r: 280, color: 'rgba(168, 85, 247, 0.025)' },
      { x: width * 0.5, y: height * 0.5, r: 220, color: 'rgba(245, 158, 11, 0.03)' }
    ];
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    centerX = width / 2;
    centerY = height / 2;
    initStarfield();
  }

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // ==========================================
  // WebSocket Gateway Connection
  // ==========================================
  function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      logConsole('Observatory linked with Solar Dispatch Gateway.', 'active');
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleServerMessage(msg);
      } catch (err) {
        console.error('WS Parse Error:', err);
      }
    };

    ws.onclose = () => {
      logConsole('Deep space connection lost. Re-establishing orbit in 2s...', 'error');
      setTimeout(connectWebSocket, 2000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  function handleServerMessage(msg) {
    if (msg.type === 'init') {
      accounts = msg.accounts || [];
      currentMode = msg.mode;
      updateModeUI(currentMode);
      updateStatsUI(msg.stats);
      renderAccountsTable();
    } else if (msg.type === 'account_updated') {
      const idx = accounts.findIndex(a => a.id === msg.account.id);
      if (idx !== -1) {
        accounts[idx] = { ...accounts[idx], ...msg.account };
      } else {
        accounts.push(msg.account);
      }
      if (msg.stats) updateStatsUI(msg.stats);
      renderAccountsTable();
    } else if (msg.type === 'account_deleted') {
      accounts = accounts.filter(a => a.id !== msg.id);
      if (msg.stats) updateStatsUI(msg.stats);
      renderAccountsTable();
    } else if (msg.type === 'mode_changed') {
      currentMode = msg.mode;
      updateModeUI(currentMode);
      logConsole(`Orbital dispatch mode adjusted: ${currentMode.toUpperCase()}`);
    } else if (msg.type === 'request_dispatched') {
      spawnPhotonBeam(msg.accountId, 'sun-to-planet');
      logConsole(`⚡ Solar Flare transmitted to Planet ${msg.accountId} [${msg.mode.toUpperCase()}]: "${msg.promptPreview.slice(0, 45)}..."`, 'active');
    } else if (msg.type === 'request_completed') {
      spawnPhotonBeam(msg.accountId, 'planet-to-sun');
      logConsole(`✔ Telemetry confirmed by ${msg.accountId} in ${msg.latency}ms (Signals handled: ${msg.requestCount})`, 'active');
    } else if (msg.type === 'request_failover') {
      logConsole(`⚠ Gravitational anomaly on ${msg.failedAccountId}: ${msg.reason}. Routing to adjacent planet...`, 'failover');
    }
  }

  // ==========================================
  // Photon Beam & Energy Flare Engine
  // ==========================================
  function spawnPhotonBeam(targetAccountId, direction) {
    activePhotons.push({
      targetId: targetAccountId,
      direction, // 'sun-to-planet' | 'planet-to-sun'
      progress: 0,
      speed: 0.02 + Math.random() * 0.015,
      color: direction === 'sun-to-planet' ? '#f59e0b' : '#38bdf8',
      size: 4 + Math.random() * 2.5
    });
  }

  function maskEmail(email) {
    if (!email) return 'unknown@planet';
    const parts = email.split('@');
    if (parts.length < 2) return email;
    const name = parts[0];
    const domain = parts[1];
    const prefix = name.length > 3 ? name.slice(0, 3) : name.slice(0, 1);
    return `${prefix}***@${domain}`;
  }

  // Calculate Keplerian Planetary Coordinates
  function getPlanetaryPositions() {
    const total = accounts.length;
    if (total === 0) return [];

    const minDim = Math.min(width, height);
    // Scale distance based on screen dimensions
    const maxOrbitDist = Math.max(160, Math.min(minDim * 0.44, 460));
    const baseDist = Math.max(110, minDim * 0.18);
    const distStep = total > 1 ? (maxOrbitDist - baseDist) / (total - 1) : 0;

    return accounts.map((acc, index) => {
      const preset = PLANET_PRESETS[index % PLANET_PRESETS.length];
      const orbitDistance = total === 1 ? (baseDist + maxOrbitDist) * 0.5 : baseDist + distStep * index;

      // Keplerian speed: inner planets orbit faster
      const keplerSpeed = 0.12 + (1 / Math.sqrt(orbitDistance)) * 2.8;
      // Staggered initial offset + dynamic revolution
      const initialPhase = (index * (Math.PI * 2)) / total;
      const angle = initialPhase + epochTime * keplerSpeed * 0.15;

      const x = centerX + Math.cos(angle) * orbitDistance;
      const y = centerY + Math.sin(angle) * orbitDistance;

      return {
        account: acc,
        preset,
        index,
        orbitDistance,
        x,
        y,
        angle,
        radius: preset.radius
      };
    });
  }

  // ==========================================
  // Master Render Loop (60 FPS Solar Simulation)
  // ==========================================
  let lastTime = performance.now();

  function animate(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    epochTime += dt;

    ctx.clearRect(0, 0, width, height);

    // 1. Deep Space Starfield & Ambient Nebulae
    drawDeepSpace();

    const planets = getPlanetaryPositions();

    // 2. Concentric Keplerian Planetary Orbits
    drawOrbitPaths(planets);

    // 3. Photon Beams & Solar Flares in Transit
    drawPhotonBeams(planets);

    // 4. Central Sun (Sol Core)
    drawSolCore();

    // 5. Planetary Celestial Bodies & Shaders
    drawPlanets(planets);

    requestAnimationFrame(animate);
  }

  // ==========================================
  // Visual Elements Rendering
  // ==========================================

  function drawDeepSpace() {
    // Nebulae
    for (const neb of nebulae) {
      const grad = ctx.createRadialGradient(neb.x, neb.y, 10, neb.x, neb.y, neb.r);
      grad.addColorStop(0, neb.color);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(neb.x, neb.y, neb.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Stars with natural scintillation
    for (const star of stars) {
      const alpha = star.baseAlpha + Math.sin(epochTime * star.twinkleSpeed + star.twinklePhase) * 0.25;
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0.1, Math.min(1, alpha))})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawOrbitPaths(planets) {
    ctx.save();

    if (planets.length === 0) {
      // Draw empty preview orbits
      const dummyDistances = [120, 180, 250, 330];
      dummyDistances.forEach((dist, idx) => {
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.035 - idx * 0.006})`;
        ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.arc(centerX, centerY, dist, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Ambient guide text
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.font = '500 0.82rem "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NO PLANETARY NODES DOCKED // OPEN "🪐 FLEET MANAGER" TO CONNECT SESSIONS', centerX, centerY + 180);
      ctx.restore();
      return;
    }

    // Draw elliptical / circular orbital track for each active planet
    planets.forEach(({ orbitDistance, index }) => {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 8]);
      ctx.beginPath();
      ctx.arc(centerX, centerY, orbitDistance, 0, Math.PI * 2);
      ctx.stroke();

      // Faint Perihelion & Aphelion Ticks
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.12)';
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(centerX, centerY, orbitDistance, 0, Math.PI * 0.03);
      ctx.stroke();

      // Orbit Index Marker
      const labelAngle = index * 0.75 + Math.PI;
      const lx = centerX + Math.cos(labelAngle) * orbitDistance;
      const ly = centerY + Math.sin(labelAngle) * orbitDistance;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.font = '600 0.55rem "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`ORBIT ${index + 1}`, lx, ly);
    });

    ctx.restore();
  }

  function drawPhotonBeams(planets) {
    const planetMap = new Map(planets.map(p => [p.account.id, p]));

    activePhotons = activePhotons.filter(p => {
      const planet = planetMap.get(p.targetId);
      if (!planet) return false;

      p.progress += p.speed;
      if (p.progress >= 1) return false;

      const t = p.direction === 'sun-to-planet' ? p.progress : 1 - p.progress;

      // Linear heliocentric vector
      const px = centerX + (planet.x - centerX) * t;
      const py = centerY + (planet.y - centerY) * t;

      ctx.save();

      // Particle Flare Tail
      const tailLength = 22;
      const angle = Math.atan2(planet.y - centerY, planet.x - centerX);
      const tailAngle = p.direction === 'sun-to-planet' ? angle + Math.PI : angle;

      const grad = ctx.createLinearGradient(
        px, py,
        px + Math.cos(tailAngle) * tailLength,
        py + Math.sin(tailAngle) * tailLength
      );
      grad.addColorStop(0, p.color);
      grad.addColorStop(1, 'transparent');

      ctx.strokeStyle = grad;
      ctx.lineWidth = p.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(tailAngle) * tailLength, py + Math.sin(tailAngle) * tailLength);
      ctx.stroke();

      // Main Photon Head
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(px, py, p.size * 0.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      return true;
    });
  }

  function drawSolCore() {
    const sunRadius = 56;
    const pulse = Math.sin(epochTime * 2.5) * 4;

    ctx.save();

    // 1. Outermost Ambient Corona Halo
    const outerHalo = ctx.createRadialGradient(
      centerX, centerY, sunRadius * 0.5,
      centerX, centerY, sunRadius + 60 + pulse
    );
    outerHalo.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
    outerHalo.addColorStop(0.5, 'rgba(234, 88, 12, 0.08)');
    outerHalo.addColorStop(1, 'transparent');

    ctx.fillStyle = outerHalo;
    ctx.beginPath();
    ctx.arc(centerX, centerY, sunRadius + 60 + pulse, 0, Math.PI * 2);
    ctx.fill();

    // 2. Solar Prominence Flares (Rotating solar lobes)
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(epochTime * 0.08);

    const prominenceCount = 10;
    for (let i = 0; i < prominenceCount; i++) {
      const angle = (i * Math.PI * 2) / prominenceCount;
      const lobeLen = sunRadius + 14 + Math.sin(epochTime * 3 + i) * 6;
      const lx = Math.cos(angle) * lobeLen;
      const ly = Math.sin(angle) * lobeLen;

      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.beginPath();
      ctx.arc(lx, ly, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Intermediate Luminous Chromosphere
    const chromo = ctx.createRadialGradient(
      centerX, centerY, 5,
      centerX, centerY, sunRadius + 12
    );
    chromo.addColorStop(0, '#ffffff');
    chromo.addColorStop(0.2, '#fef08a');
    chromo.addColorStop(0.5, '#f59e0b');
    chromo.addColorStop(0.85, '#ea580c');
    chromo.addColorStop(1, '#991b1b');

    ctx.fillStyle = chromo;
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 32;
    ctx.beginPath();
    ctx.arc(centerX, centerY, sunRadius, 0, Math.PI * 2);
    ctx.fill();

    // 4. Subtle Inner Solar Compass Ring
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.arc(centerX, centerY, sunRadius - 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 5. Sun Core Typography
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 1.15rem "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SOL CORE', centerX, centerY - 8);

    // Status Subtitle
    let solarStatus = 'HELIOSPHERE READY';
    if (accounts.length === 0) {
      solarStatus = 'NO PLANETS';
    } else {
      const anyWorking = accounts.some(a => a.status === 'working');
      if (anyWorking) solarStatus = 'DISPATCHING TRAFFIC';
      else if (!accounts.every(a => a.status === 'ready')) solarStatus = 'ORBITAL FLUID';
    }

    ctx.fillStyle = '#431407';
    ctx.font = '700 0.62rem "JetBrains Mono", monospace';
    ctx.fillText(solarStatus, centerX, centerY + 12);

    ctx.restore();
  }

  function drawPlanets(planets) {
    planets.forEach((p) => {
      const { account, preset, x, y, radius, angle } = p;
      const isWorking = account.status === 'working';
      const isCooldown = account.status === 'cooldown';
      const isError = account.status === 'error';
      const isHovered = hoveredNodeId === account.id;

      ctx.save();

      // Atmospheric Status Halo Colors
      let statusColor = '#10b981'; // ready
      if (isWorking) statusColor = '#38bdf8';
      else if (isCooldown) statusColor = '#f97316';
      else if (isError) statusColor = '#f43f5e';

      // 1. Active Ion Halo / Atmospheric Aurora
      if (isWorking || isHovered) {
        ctx.fillStyle = isWorking ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255, 255, 255, 0.15)';
        ctx.beginPath();
        ctx.arc(x, y, radius + 14, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Saturn-style Planetary Rings (behind the planet)
      if (preset.hasRings) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.35); // axial tilt
        ctx.scale(1, 0.32); // ellipse projection

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, radius + 16, Math.PI, Math.PI * 2); // upper half behind
        ctx.stroke();

        ctx.restore();
      }

      // 3. Planet Sphere with Physics-Based Solar Lighting
      // The side facing the Sun (angle back to center) is lit with bright specular sunlight
      const sunAngle = Math.atan2(centerY - y, centerX - x);
      const lightSourceX = x + Math.cos(sunAngle) * (radius * 0.45);
      const lightSourceY = y + Math.sin(sunAngle) * (radius * 0.45);

      const sphereGrad = ctx.createRadialGradient(
        lightSourceX, lightSourceY, 2,
        x, y, radius
      );
      sphereGrad.addColorStop(0, preset.colors[0]);
      sphereGrad.addColorStop(0.55, preset.colors[1]);
      sphereGrad.addColorStop(1, preset.colors[2]);

      ctx.fillStyle = sphereGrad;
      ctx.shadowColor = statusColor;
      ctx.shadowBlur = isWorking ? 20 : 8;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      // 4. Atmospheric Jupiter Bands (if applicable)
      if (preset.hasBands) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, radius - 1, 0, Math.PI * 2);
        ctx.clip();

        ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
        ctx.fillRect(x - radius, y - radius * 0.3, radius * 2, radius * 0.25);
        ctx.fillRect(x - radius, y + radius * 0.1, radius * 2, radius * 0.2);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.fillRect(x - radius, y - radius * 0.05, radius * 2, radius * 0.15);
        ctx.restore();
      }

      // 5. Planetary Terminator Shadow (Dark side away from Sun)
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.clip();

      const shadowAngle = sunAngle + Math.PI;
      const shadowX = x + Math.cos(shadowAngle) * (radius * 0.5);
      const shadowY = y + Math.sin(shadowAngle) * (radius * 0.5);

      const shadowGrad = ctx.createRadialGradient(
        shadowX, shadowY, 0,
        x, y, radius
      );
      shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
      shadowGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.2)');
      shadowGrad.addColorStop(1, 'transparent');

      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 6. Saturn Rings (front half over the planet)
      if (preset.hasRings) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.35);
        ctx.scale(1, 0.32);

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, radius + 16, 0, Math.PI); // front half
        ctx.stroke();

        ctx.restore();
      }

      // 7. Status Rim Border
      ctx.shadowBlur = 0;
      ctx.strokeStyle = statusColor;
      ctx.lineWidth = isWorking ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();

      // 8. Monospace Node Identification Pill (Below Planet)
      const pillW = 76;
      const pillH = 18;
      const pillX = x - pillW / 2;
      const pillY = y + radius + 10;

      ctx.fillStyle = 'rgba(6, 10, 20, 0.88)';
      roundRect(ctx, pillX, pillY, pillW, pillH, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = statusColor;
      ctx.font = '700 0.64rem "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${account.id} • ${account.requestCount}q`, x, pillY + pillH / 2);

      // 9. Email Badge (Above Planet)
      const topLabel = maskEmail(account.email);
      const topW = 96;
      const topH = 17;
      const topX = x - topW / 2;
      const topY = y - radius - 24;

      ctx.fillStyle = 'rgba(6, 10, 20, 0.88)';
      roundRect(ctx, topX, topY, topW, topH, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.stroke();

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 0.62rem "Space Grotesk", sans-serif';
      ctx.fillText(topLabel, x, topY + topH / 2);

      ctx.restore();
    });
  }

  function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  // ==========================================
  // Mouse & Planetary Hover Telemetry
  // ==========================================
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const planets = getPlanetaryPositions();
    let hit = null;

    for (const item of planets) {
      const dist = Math.hypot(mouseX - item.x, mouseY - item.y);
      if (dist <= item.radius + 12) {
        hit = item;
        break;
      }
    }

    if (hit) {
      hoveredNodeId = hit.account.id;
      canvas.style.cursor = 'pointer';

      // Show Planetary HUD Tooltip
      tooltip.style.display = 'block';
      tooltip.style.left = `${hit.x}px`;
      tooltip.style.top = `${hit.y - hit.radius - 20}px`;

      const statusColor = hit.account.status === 'ready' ? '#10b981' : (hit.account.status === 'working' ? '#38bdf8' : '#f97316');

      tooltip.innerHTML = `
        <div class="tooltip-header">
          <div class="tooltip-title">${hit.preset.name}</div>
          <div class="tooltip-class">${hit.preset.class}</div>
        </div>
        <div class="tooltip-row">
          <span class="label">NODE ID</span>
          <span class="val" style="color:#f59e0b">${hit.account.id}</span>
        </div>
        <div class="tooltip-row">
          <span class="label">EMAIL</span>
          <span class="val">${hit.account.email}</span>
        </div>
        <div class="tooltip-row">
          <span class="label">STATUS</span>
          <span class="val" style="color:${statusColor}">${hit.account.status.toUpperCase()}</span>
        </div>
        <div class="tooltip-row">
          <span class="label">ORBIT DIST</span>
          <span class="val">${Math.round(hit.orbitDistance)} AU</span>
        </div>
        <div class="tooltip-row">
          <span class="label">TOTAL REQS</span>
          <span class="val">${hit.account.requestCount}</span>
        </div>
        <div class="tooltip-row">
          <span class="label">LAST LATENCY</span>
          <span class="val">${hit.account.latency || 0} ms</span>
        </div>
        <div class="tooltip-row">
          <span class="label">SESSION AUTH</span>
          <span class="val" style="color:${hit.account.hasCookies ? '#10b981' : '#f43f5e'}">${hit.account.hasCookies ? 'ACTIVE' : 'MISSING'}</span>
        </div>
      `;
    } else {
      hoveredNodeId = null;
      canvas.style.cursor = 'default';
      tooltip.style.display = 'none';
    }
  });

  canvas.addEventListener('mouseleave', () => {
    hoveredNodeId = null;
    tooltip.style.display = 'none';
  });

  // UI Controls & Handlers
  function updateModeUI(mode) {
    const tabs = modeSelector.querySelectorAll('.segment-btn, .mode-tab');
    tabs.forEach(tab => {
      if (tab.dataset.mode === mode) {
        tab.classList.add('active');
        tab.setAttribute('aria-selected', 'true');
      } else {
        tab.classList.remove('active');
        tab.setAttribute('aria-selected', 'false');
      }
    });
  }

  function updateStatsUI(stats) {
    if (!stats) return;
    statReady.textContent = stats.ready;
    statTotal.textContent = stats.total;
    statRequests.textContent = stats.totalRequests;
  }

  function logConsole(message, type = 'normal') {
    const span = document.createElement('span');
    span.className = `feed-item ${type}`;
    span.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    consoleFeed.innerHTML = '';
    consoleFeed.appendChild(span);
  }

  // Mode Selection
  modeSelector.addEventListener('click', (e) => {
    const tab = e.target.closest('.segment-btn, .mode-tab');
    if (tab) {
      const newMode = tab.dataset.mode;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ action: 'set_mode', mode: newMode }));
      } else {
        fetch('/api/mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: newMode })
        });
      }
    }
  });

  // Test Request Transmission
  btnSendTest.addEventListener('click', async () => {
    if (accounts.length === 0) {
      logConsole('⚠ Fleet is empty. Please open "🪐 Fleet Manager" to dock an account first.', 'failover');
      accountsModal.classList.add('show');
      renderAccountsTable();
      return;
    }

    btnSendTest.disabled = true;
    btnSendTest.style.opacity = '0.7';
    logConsole('⚡ Initiating test transmission across solar router...', 'active');

    try {
      const res = await fetch('/api/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gemini-3.8-flash',
          prompt: 'Translate subtitle timeline: 00:00:01,000 --> 00:00:04,500 "Welcome to QuackPool PRO Solar System Load Balancer" to Khmer.'
        })
      });
      const data = await res.json();
      if (data.success) {
        logConsole(`✔ Solar transmission succeeded via Planet ${data.result.accountId} in ${data.result.latency}ms`, 'active');
      } else {
        logConsole(`✖ Solar transmission failed: ${data.error}`, 'error');
      }
    } catch (err) {
      logConsole(`✖ Telemetry error: ${err.message}`, 'error');
    } finally {
      btnSendTest.disabled = false;
      btnSendTest.style.opacity = '1';
    }
  });

  // Copy IP Endpoint
  ipBadge.addEventListener('click', () => {
    navigator.clipboard.writeText('http://127.0.0.1:8765/v1');
    const endpointEl = ipBadge.querySelector('.meta-text, .endpoint-text');
    const originalText = endpointEl ? endpointEl.textContent : '';
    if (endpointEl) endpointEl.textContent = 'COPIED!';
    setTimeout(() => {
      if (endpointEl) endpointEl.textContent = originalText;
    }, 1500);
  });

  // ==========================================
  // Fleet Manager Modal & Accounts Table
  // ==========================================
  btnOpenAccounts.addEventListener('click', () => {
    accountsModal.classList.add('show');
    renderAccountsTable();
  });

  btnCloseModal.addEventListener('click', () => {
    accountsModal.classList.remove('show');
  });

  accountsModal.addEventListener('click', (e) => {
    if (e.target === accountsModal) {
      accountsModal.classList.remove('show');
    }
  });

  function renderAccountsTable() {
    if (!accountsTableBody) return;
    accountsTableBody.innerHTML = '';

    if (accounts.length === 0) {
      accountsTableBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; color:var(--grey-400); padding:24px; font-style:italic;">
            No accounts configured in pool. Paste your Gemini Web session cookies above to start.
          </td>
        </tr>
      `;
      return;
    }

    accounts.forEach((acc) => {
      const tr = document.createElement('tr');
      const statusClass = `status-${acc.status}`;
      tr.innerHTML = `
        <td><strong style="color:var(--grey-100);">${acc.id}</strong></td>
        <td>${acc.email}</td>
        <td><span class="type-pill">${acc.type}</span></td>
        <td><span class="status-badge ${statusClass}">${acc.status}</span></td>
        <td>${acc.requestCount}</td>
        <td style="color:${acc.hasCookies ? 'var(--emerald-500)' : 'var(--grey-400)'};">${acc.hasCookies ? '✔ Active' : '— Missing'}</td>
        <td>
          <button class="btn-table-action" onclick="window.resetAccount('${acc.id}')">Reset</button>
          <button class="btn-table-action danger" onclick="window.deleteAccount('${acc.id}')">Remove</button>
        </td>
      `;
      accountsTableBody.appendChild(tr);
    });
  }

  window.resetAccount = async (id) => {
    await fetch(`/api/accounts/${id}/reset`, { method: 'POST' });
    logConsole(`Orbital telemetry reset for Planet ${id}`);
  };

  window.deleteAccount = async (id) => {
    if (confirm(`Discharge planet node ${id} from solar fleet?`)) {
      await fetch(`/api/accounts/${id}`, { method: 'DELETE' });
      logConsole(`Planet ${id} discharged from orbit.`);
    }
  };

  btnAddAccount.addEventListener('click', async () => {
    const id = document.getElementById('inputAccId').value.trim();
    const email = document.getElementById('inputAccEmail').value.trim();
    const psid = document.getElementById('inputPSID').value.trim();
    const psidts = document.getElementById('inputPSIDTS').value.trim();

    if (!email) {
      alert('Please enter an account email.');
      return;
    }

    const payload = {
      id: id || undefined,
      email,
      type: 'WEB',
      cookies: {
        '__Secure-1PSID': psid,
        '__Secure-1PSIDTS': psidts
      }
    };

    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        document.getElementById('inputAccId').value = '';
        document.getElementById('inputAccEmail').value = '';
        document.getElementById('inputPSID').value = '';
        document.getElementById('inputPSIDTS').value = '';
        renderAccountsTable();
        logConsole(`Docked planet ${data.account.id} (${email}) into solar orbit.`);
      }
    } catch (err) {
      alert(`Error docking account: ${err.message}`);
    }
  });

  // Launch Engine
  connectWebSocket();
  requestAnimationFrame(animate);
})();
