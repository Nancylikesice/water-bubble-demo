import { prepareWithSegments, layoutWithLines, layoutNextLine, type LayoutCursor } from '../../src/layout.ts';

// --- 1. 常量与文本预计算 ---
const FONT_FAMILY = '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, serif';
const BODY_FONT = `20px ${FONT_FAMILY}`; 
const BODY_LINE_HEIGHT = 32;
const HEADLINE_FONT = `700 70px ${FONT_FAMILY}`; 

// 首字下沉配置
const DROP_CAP_FONT = `400 95px ${FONT_FAMILY}`; 
const DROP_CAP_WIDTH = 80; 
const DROP_CAP_LINES = 3;  

const HEADLINE_TEXT = 'AQUATIC WHISPERS: DRIFTING BUBBLES';

// 文本拆分与拼接
const RAW_TEXT = `The crystal-clear water flows quietly, its translucent ripples rising and falling with a gentle rhythm. Crystal-like bubbles leisurely descend into the pool, wandering freely. They gently float upwards and slowly drift, shuttling unhindered through the pristine water. Between their floating and sinking, they wash away all noise and restlessness. \n\n`;
const FULL_BODY = RAW_TEXT + RAW_TEXT.repeat(14);
const FIRST_LETTER = FULL_BODY.charAt(0); // 提取出大写 T
const BODY_TEXT = FULL_BODY.slice(1);     // 剩余正文

await document.fonts.ready;
const preparedHeadline = prepareWithSegments(HEADLINE_TEXT, HEADLINE_FONT);
const preparedBody = prepareWithSegments(BODY_TEXT, BODY_FONT);

const stage = document.getElementById('stage') as HTMLDivElement;
const canvas = document.getElementById('ripple-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
let W = window.innerWidth; let H = window.innerHeight;
canvas.width = W; canvas.height = H;

// --- 2. 惰性物理泡泡 ---
interface Bubble { id: number; x: number; y: number; r: number; vx: number; vy: number; isDragging: boolean; el: HTMLDivElement; }
const bubbles: Bubble[] = [
  { id: 1, x: W * 0.3, y: H * 0.6, r: 85, vx: 20, vy: -15, isDragging: false, el: document.createElement('div') },
  { id: 2, x: W * 0.7, y: H * 0.8, r: 110, vx: -12, vy: -18, isDragging: false, el: document.createElement('div') },
  { id: 3, x: W * 0.5, y: H * 0.4, r: 55, vx: -25, vy: 20, isDragging: false, el: document.createElement('div') },
  { id: 4, x: W * 0.8, y: H * 0.3, r: 70, vx: 25, vy: 25, isDragging: false, el: document.createElement('div') }
];
bubbles.forEach(b => {
  b.el.className = 'bubble';
  b.el.style.width = `${b.r * 2}px`; b.el.style.height = `${b.r * 2}px`;
  stage.appendChild(b.el);
});

// 水波纹系统
interface Ripple { x: number; y: number; radius: number; alpha: number; type: 'impact' | 'trail'; }
let ripples: Ripple[] = [];
function createRipple(x: number, y: number, type: 'impact' | 'trail') {
  ripples.push({ x, y, radius: type === 'impact' ? 20 : 5, alpha: type === 'impact' ? 0.6 : 0.25, type });
}

// --- 3. DOM 池化系统 ---
const linePool: HTMLSpanElement[] = [];
function syncLinePool(count: number) {
  while (linePool.length < count) {
    const el = document.createElement('span');
    stage.appendChild(el);
    linePool.push(el);
  }
  for (let i = 0; i < linePool.length; i++) {
    linePool[i]!.style.display = i < count ? '' : 'none';
  }
}

// 交互逻辑
let draggedBubble: Bubble | null = null; let dragOffset = { x: 0, y: 0 };
window.addEventListener('pointerdown', (e) => {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]!; const dx = e.clientX - b.x; const dy = e.clientY - b.y;
    if (Math.sqrt(dx*dx + dy*dy) < b.r) {
      b.isDragging = true; draggedBubble = b; dragOffset = { x: dx, y: dy };
      createRipple(b.x, b.y, 'impact'); return;
    }
  }
});
window.addEventListener('pointermove', (e) => {
  if (draggedBubble) {
    draggedBubble.x = e.clientX - dragOffset.x; draggedBubble.y = e.clientY - dragOffset.y;
    if (Math.random() < 0.25) createRipple(draggedBubble.x, draggedBubble.y, 'trail');
  }
});
window.addEventListener('pointerup', () => { if (draggedBubble) draggedBubble.isDragging = false; draggedBubble = null; });
window.addEventListener('resize', () => { W = window.innerWidth; H = window.innerHeight; canvas.width = W; canvas.height = H; });

// --- 🌟 核心算法：区间切割 (Carve Slots) ---
type Interval = { left: number; right: number };
function carveTextLineSlots(base: Interval, blocked: Interval[]): Interval[] {
  let slots = [base];
  for (const interval of blocked) {
    const next: Interval[] = [];
    for (const slot of slots) {
      if (interval.right <= slot.left || interval.left >= slot.right) {
        next.push(slot);
        continue;
      }
      if (interval.left > slot.left) next.push({ left: slot.left, right: interval.left });
      if (interval.right < slot.right) next.push({ left: interval.right, right: slot.right });
    }
    slots = next;
  }
  // 🌟 终极防破碎魔法：黄金平衡点 85，保证既能紧贴圆形，又不会切碎长单词
  return slots.filter(slot => slot.right - slot.left >= 85);
}

// --- 4. 主渲染引擎 ---
let lastTime = performance.now();

function render(now: number) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  for (const b of bubbles) {
    if (!b.isDragging) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      let bounced = false;
      if (b.x - b.r < 0) { b.x = b.r; b.vx *= -1; bounced = true; }
      if (b.x + b.r > W) { b.x = W - b.r; b.vx *= -1; bounced = true; }
      if (b.y - b.r < 0) { b.y = b.r; b.vy *= -1; bounced = true; }
      if (b.y + b.r > H) { b.y = H - b.r; b.vy *= -1; bounced = true; }
      if (bounced) createRipple(b.x, b.y, 'impact');
      else if (Math.random() < 0.03) createRipple(b.x, b.y, 'trail');
    }
    b.el.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px)`;
  }

  const padding = 50;
  const positionedLines: { text: string, x: number, y: number, type: 'headline' | 'dropcap' | 'body' }[] = [];
  
  // 标题排版
  const headLayout = layoutWithLines(preparedHeadline, W - padding * 2, 85);
  let currentY = padding + 20; 
  for (const line of headLayout.lines) {
    positionedLines.push({ text: line.text, x: padding, y: currentY, type: 'headline' });
    currentY += 85;
  }

  // 三栏排版设定
  const bodyTop = currentY + 30; 
  const columnCount = 3; 
  const gap = 40;
  const columnWidth = (W - padding * 2 - gap * (columnCount - 1)) / columnCount;
  
  // 把巨大的首字母 T 推入渲染队列
  positionedLines.push({ text: FIRST_LETTER, x: padding, y: bodyTop - 12, type: 'dropcap' });

  let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 1 };

  for (let col = 0; col < columnCount; col++) {
    const colX = padding + col * (columnWidth + gap);
    let lineTop = bodyTop;

    while (lineTop + BODY_LINE_HEIGHT <= H - padding) {
      const blockedIntervals: Interval[] = [];
      const currentLineIndex = Math.round((lineTop - bodyTop) / BODY_LINE_HEIGHT);

      // 制造首字下沉的隐形方块障碍物
      if (col === 0 && currentLineIndex < DROP_CAP_LINES) {
        blockedIntervals.push({ left: colX, right: colX + DROP_CAP_WIDTH });
      }

      // 物理泡泡障碍物计算
      for (const b of bubbles) {
        const dy = lineTop + (BODY_LINE_HEIGHT / 2) - b.y;
        
        // 🌟 纯粹的圆形排斥场：废弃生硬的挡板，还原完美的圆弧环绕感
        const exclusionRadius = b.r + 16; 
        
        if (Math.abs(dy) < exclusionRadius) {
          const dx = Math.sqrt(exclusionRadius * exclusionRadius - dy * dy);
          blockedIntervals.push({ 
            left: b.x - dx, 
            right: b.x + dx 
          });
        }
      }

      const baseInterval = { left: colX, right: colX + columnWidth };
      const slots = carveTextLineSlots(baseInterval, blockedIntervals);

      slots.sort((a, b) => a.left - b.left);

      for (const slot of slots) {
        const slotWidth = slot.right - slot.left;
        let line = layoutNextLine(preparedBody, cursor, slotWidth);
        
        if (!line) {
          cursor = { segmentIndex: 0, graphemeIndex: 1 };
          line = layoutNextLine(preparedBody, cursor, slotWidth);
        }
        
        if (line) {
          positionedLines.push({ text: line.text, x: slot.left, y: lineTop, type: 'body' });
          cursor = line.end; 
        }
      }
      lineTop += BODY_LINE_HEIGHT;
    }
  }

  // DOM 更新与样式分配
  syncLinePool(positionedLines.length);
  for (let i = 0; i < positionedLines.length; i++) {
    const el = linePool[i]!;
    const pos = positionedLines[i]!;
    
    // 初始化默认文本样式
    el.style.color = '#ffffff';
    el.style.textShadow = '0 2px 8px rgba(0,0,0,0.8), 0 0 3px rgba(0,0,0,1)';

    if (pos.type === 'headline') {
      el.className = 'headline-line';
      el.style.font = HEADLINE_FONT; 
      el.style.lineHeight = `85px`;
    } else if (pos.type === 'dropcap') {
      // 首字下沉专属金色样式
      el.className = 'dropcap';
      el.style.font = DROP_CAP_FONT;
      el.style.lineHeight = `${BODY_LINE_HEIGHT * DROP_CAP_LINES}px`;
      el.style.color = '#F5D061'; 
      el.style.textShadow = '2px 4px 10px rgba(0,0,0,0.6)'; 
    } else {
      el.className = 'line';
      el.style.font = BODY_FONT; 
      el.style.lineHeight = `${BODY_LINE_HEIGHT}px`;
    }
    
    if (el.textContent !== pos.text) el.textContent = pos.text;
    el.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  }

  // 水纹渲染
  ctx.clearRect(0, 0, W, H);
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]!;
    r.radius += r.type === 'impact' ? 1.5 : 0.6; 
    r.alpha -= r.type === 'impact' ? 0.015 : 0.004; 
    if (r.alpha <= 0) { ripples.splice(i, 1); continue; }
    ctx.beginPath(); ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${r.alpha})`;
    ctx.lineWidth = r.type === 'impact' ? 1.2 : 0.5;
    ctx.stroke();
  }

  requestAnimationFrame(render);
}

requestAnimationFrame(render);