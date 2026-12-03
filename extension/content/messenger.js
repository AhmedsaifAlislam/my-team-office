/* ====================================================================
   MY TEAM — Messenger capture (CAS-Optimized Smart Scraper)
   نسخة مطورة: واجهة صغيرة عائمة وقابلة للتحريك + استخراج النصوص والصور
   ==================================================================== */
(() => {
  if (window.__mtMessengerCaptureLoaded) return;
  window.__mtMessengerCaptureLoaded = true;

  const isMessengerPage =
    location.hostname.includes("messenger.com") ||
    /^\/messages(\/|$)/.test(location.pathname);
  if (!isMessengerPage) return;

  const ROOT_ID = "mt-capture-root";
  if (document.getElementById(ROOT_ID)) return;

  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.className = "mt-capture-widget";
  root.dir = "rtl";
  root.innerHTML = `
    <style>
      .mt-capture-widget {
        position: fixed;
        right: 12px;
        top: 120px;
        z-index: 2147483646;
        background: rgba(12, 17, 24, 0.96);
        color: #e2ebf5;
        border: 1px solid #26364b;
        border-radius: 8px;
        padding: 6px;
        width: 150px;
        box-shadow: 0 4px 10px rgba(0,0,0,0.3);
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-family: "Cairo", "Segoe UI", sans-serif;
        direction: rtl;
      }
      
      .mt-capture-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        cursor: move;
        padding: 2px 4px 4px;
        gap: 4px;
      }
      .mt-capture-title {
        font-size: 10px;
        font-weight: 800;
        color: #9fd7ff;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .mt-capture-close {
        background: #24303f;
        color: #b9c6d6;
        border: none;
        border-radius: 6px;
        width: 16px;
        height: 16px;
        font-size: 11px;
        line-height: 1;
        cursor: pointer;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .mt-capture-close:hover { background: #ff4d4d; color: #fff; }
      
      .mt-capture-body { display: flex; flex-direction: column; gap: 5px; }
      
      .mt-capture-btn {
        cursor: pointer;
        border-radius: 6px;
        padding: 5px 7px;
        font-size: 11px;
        font-weight: 700;
        border: none;
        width: 100%;
        font-family: inherit;
      }
      .mt-capture-btn.primary { background: #5ef2a0; color: #08110c; }
      .mt-capture-btn.auto { background: #f2d85e; color: #1a1a0a; }
      .mt-capture-btn.auto.active { background: #ff9b4d; color: #1a1008; }
      .mt-interval-select {
        width: 100%;
        border-radius: 6px;
        border: 1px solid #26364b;
        background: #080b10;
        color: #e2ebf5;
        font-size: 10px;
        padding: 4px 6px;
        font-family: inherit;
        cursor: pointer;
      }
      .mt-capture-panel {
        display: flex;
        flex-direction: column;
        gap: 5px;
        border-top: 1px solid #26364b;
        padding-top: 4px;
      }
      .mt-capture-panel[hidden] { display: none; }
      .mt-capture-text {
        width: 100%;
        height: 60px;
        background: #080b10;
        color: #e2ebf5;
        border: 1px solid #26364b;
        border-radius: 6px;
        padding: 5px;
        font-size: 10px;
        font-family: inherit;
        resize: vertical;
      }
      .mt-capture-status {
        min-height: 12px;
        font-size: 10px;
        line-height: 1.3;
        color: #8aa0b6;
      }
      .mt-capture-status.ok { color: #5ef2a0; }
      .mt-capture-status.err { color: #ff7b7b; }
      
      /* Progress bar styles */
      .mt-progress-container {
        display: none;
        flex-direction: column;
        gap: 3px;
        margin-top: 2px;
      }
      .mt-progress-container.visible { display: flex; }
      .mt-progress-bar {
        height: 4px;
        background: #080b10;
        border: 1px solid #26364b;
        border-radius: 2px;
        overflow: hidden;
      }
      .mt-progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #5ef2a0, #f2d85e);
        border-radius: 2px;
        transition: width 0.2s ease;
        width: 0%;
      }
      .mt-progress-text {
        font-size: 9px;
        color: #8aa0b6;
        text-align: center;
      }
      
      /* Dragging state */
      .mt-capture-widget.dragging { opacity: 0.92; z-index: 2147483647; }
      
      /* Collapsed state - now just a small icon button */
      .mt-capture-widget.mt-collapsed {
        width: 32px;
        height: 32px;
        padding: 0;
        border-radius: 999px;
        z-index: 2147483646;
      }
      .mt-capture-widget.mt-collapsed > *:not(.mt-capture-header) { display: none; }
      .mt-capture-widget.mt-collapsed .mt-capture-header { margin: 0; padding: 0; }
      .mt-capture-widget.mt-collapsed .mt-capture-close { display: none; }
      .mt-capture-widget.mt-collapsed .mt-capture-title-text { display: none; }
      .mt-capture-widget.mt-collapsed .mt-capture-icon { margin: 0; }
    </style>

    <div class="mt-capture-header" title="اسحبني للتحريك">
      <span class="mt-capture-icon">📥</span>
      <span class="mt-capture-title-text"> التقاط الرسائل</span>
      <button class="mt-capture-btn-close" title="طي/تكبير">–</button>
    </div>

    <div class="mt-capture-body">
      <select id="mt-interval-select" class="mt-interval-select" title="فترة الالتقاط التلقائي">
        <option value="10">كل 10 دقائق</option>
        <option value="20">كل 20 دقيقة</option>
        <option value="30" selected>كل 30 دقيقة</option>
      </select>
      <button id="mt-capture-btn" class="mt-capture-btn primary">📥 التقاط الآن</button>
      <button id="mt-auto-capture-btn" class="mt-capture-btn auto">⏰ تفعيل التقاط تلقائي</button>

      <!-- Progress indicator -->
      <div id="mt-progress-container" class="mt-progress-container">
        <div class="mt-progress-bar">
          <div id="mt-progress-fill" class="mt-progress-fill"></div>
        </div>
        <div id="mt-progress-text" class="mt-progress-text">جاري التحضير...</div>
      </div>

      <div id="mt-capture-panel" class="mt-capture-panel" hidden>
        <textarea id="mt-capture-text" class="mt-capture-text"></textarea>
        <button data-action="send" class="mt-capture-btn primary">إرسال للمكتب</button>
      </div>

      <div id="mt-capture-status" class="mt-capture-status"></div>
    </div>
  `;
  document.documentElement.appendChild(root);

  // --- العناصر ---
  const headerEl = root.querySelector(".mt-capture-header");
  const closeBtn = root.querySelector(".mt-capture-btn-close");
  const captureBtn = document.getElementById("mt-capture-btn");
  const autoBtn = document.getElementById("mt-auto-capture-btn");
  const intervalSelect = document.getElementById("mt-interval-select");
  const statusEl = document.getElementById("mt-capture-status");
  const progressContainer = document.getElementById("mt-progress-container");
  const progressFill = document.getElementById("mt-progress-fill");
  const progressText = document.getElementById("mt-progress-text");

  let autoCaptureInterval = null;
  let running = false;
  const seenHashes = new Set();

  function setStatus(text, tone) {
    statusEl.textContent = text || "";
    statusEl.classList.remove("ok", "err");
    if (tone) statusEl.classList.add(tone);
  }

  function setProgress(percent, text) {
    progressContainer.classList.add("visible");
    progressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    progressText.textContent = text || "";
    if (percent >= 100) {
      setTimeout(() => progressContainer.classList.remove("visible"), 1000);
    }
  }

  /**
   * Convert blob URL to base64 in the browser context
   */
  async function blobUrlToBase64(blobUrl) {
    try {
      const response = await fetch(blobUrl);
      if (!response.ok) return null;
      const blob = await response.blob();
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64 = String(reader.result).split(",")[1];
          resolve({ base64, mimeType: blob.type || "image/jpeg" });
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }

  /**
   * Convert data URL to base64
   */
  function dataUrlToBase64(dataUrl) {
    try {
      const base64 = dataUrl.split(",")[1];
      const mimeMatch = dataUrl.match(/^data:([^;]+);/);
      const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";
      return { base64, mimeType };
    } catch {
      return null;
    }
  }

  /**
   * Fetch image URL as blob (handles cross-origin/CORS for fbcdn.net images)
   */
  async function fetchImageAsBlob(imageUrl) {
    try {
      // For blob: and data: URLs, fetch directly
      if (imageUrl.startsWith("blob:") || imageUrl.startsWith("data:")) {
        const response = await fetch(imageUrl);
        if (!response.ok) return null;
        return await response.blob();
      }
      
      // For https://fbcdn.net and facebook.com images, fetch with CORS
      const response = await fetch(imageUrl, {
        mode: "cors",
        credentials: "omit",
        cache: "no-cache"
      });
      
      if (!response.ok) {
        // Try no-cors mode as fallback (won't give us blob but might work for some)
        console.warn(`[MT] Fetch failed for ${imageUrl}: ${response.status}`);
        return null;
      }
      
      return await response.blob();
    } catch (error) {
      console.warn(`[MT] Failed to fetch image: ${imageUrl}`, error);
      return null;
    }
  }

  /**
   * Convert blob to base64
   */
  function blobToBase64(blob) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = String(reader.result).split(",")[1];
        resolve({ base64, mimeType: blob.type || "image/jpeg" });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Convert an image element (img) to base64 - handles cross-origin by fetching
   */
  async function imgElementToBase64(img) {
    try {
      const src = img.src;
      if (!src) return null;

      // Wait for image to load if not already loaded
      if (!img.complete || img.naturalWidth === 0) {
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          setTimeout(reject, 5000);
        });
      }

      // Try to fetch the image as blob (handles CORS for fbcdn.net)
      const blob = await fetchImageAsBlob(src);
      if (blob) {
        return await blobToBase64(blob);
      }

      // Fallback: try canvas (works for same-origin or blob:/data:)
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        
        return new Promise((resolve) => {
          canvas.toBlob((blob) => {
            if (!blob) { resolve(null); return; }
            const reader = new FileReader();
            reader.onloadend = () => {
              const base64 = String(reader.result).split(",")[1];
              resolve({ base64, mimeType: blob.type || "image/jpeg" });
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          }, "image/jpeg", 0.85);
        });
      } catch (canvasError) {
        // Canvas tainted - cross-origin
        console.warn("[MT] Canvas tainted, image likely cross-origin:", src);
        return null;
      }
    } catch {
      return null;
    }
  }

  // ====================================================================
  // SMART IMAGE SCORING — Select best image likely to contain serial number
  // ====================================================================

  /**
   * Score an image based on likelihood of containing a serial number sticker
   * Returns score 0-100 (higher = more likely)
   */
  function scoreImageForSerial(imgData, casTextElements) {
    const img = imgData.element;
    const src = imgData.src;
    
    if (!img || !(img instanceof HTMLImageElement)) return 0;

    let score = 0;
    const width = img.naturalWidth || img.width || 0;
    const height = img.naturalHeight || img.height || 0;
    
    if (width === 0 || height === 0) return 0;

    // 1. Aspect ratio: Serial stickers are usually landscape (wider than tall)
    // Ideal ratio: 1.5 - 3.0 (e.g., 640x320, 800x400)
    const aspectRatio = width / height;
    if (aspectRatio >= 1.3 && aspectRatio <= 3.5) {
      score += 25; // Good aspect ratio for label/sticker
    } else if (aspectRatio >= 1.0 && aspectRatio < 1.3) {
      score += 15; // Square-ish, could be product photo
    } else if (aspectRatio > 3.5) {
      score += 10; // Very wide, maybe barcode area
    } else {
      score += 5;  // Portrait - less likely for serial sticker
    }

    // 2. Size scoring: Not too small (icon), not huge (full photo)
    // Sweet spot: 200-1200px on longest side
    const maxDim = Math.max(width, height);
    const minDim = Math.min(width, height);
    if (maxDim >= 300 && maxDim <= 1200 && minDim >= 150) {
      score += 20; // Ideal size for readable serial sticker
    } else if (maxDim >= 150 && maxDim <= 2000) {
      score += 10; // Acceptable range
    } else {
      score += 2;  // Too small or too large
    }

    // 3. Source domain scoring
    if (src.includes("fbcdn.net") || src.includes("facebook.com")) {
      score += 15; // Real Messenger attachments
    } else if (src.startsWith("blob:")) {
      score += 10; // Local blob
    } else if (src.startsWith("data:")) {
      score += 5;  // Data URL
    }

    // 4. Proximity to CAS text in DOM
    // Check if image is near elements containing CAS numbers
    let proximityBonus = 0;
    if (casTextElements && casTextElements.length > 0) {
      const imgRect = img.getBoundingClientRect();
      const imgCenterX = imgRect.left + imgRect.width / 2;
      const imgCenterY = imgRect.top + imgRect.height / 2;
      
      for (const textEl of casTextElements) {
        const textRect = textEl.getBoundingClientRect();
        const textCenterX = textRect.left + textRect.width / 2;
        const textCenterY = textRect.top + textRect.height / 2;
        
        const distance = Math.sqrt(
          Math.pow(imgCenterX - textCenterX, 2) + 
          Math.pow(imgCenterY - textCenterY, 2)
        );
        
        // Within 500px = strong bonus, within 1000px = moderate
        if (distance < 300) proximityBonus = Math.max(proximityBonus, 20);
        else if (distance < 600) proximityBonus = Math.max(proximityBonus, 15);
        else if (distance < 1000) proximityBonus = Math.max(proximityBonus, 10);
        else if (distance < 1500) proximityBonus = Math.max(proximityBonus, 5);
      }
    }
    score += proximityBonus;

    // 5. Image type bonus
    if (imgData.type === 'message-img' || imgData.type === 'media-img') {
      score += 10; // Directly in message bubble
    }

    // 6. Heuristic: Check if image URL suggests it's an attachment (not profile pic)
    if (src.includes("attachment") || src.includes("media") || src.includes("photo")) {
      score += 5;
    }

    // Cap at 100
    return Math.min(score, 100);
  }

  /**
   * Select the best image for serial number extraction
   * Returns the best image data or null
   */
  function selectBestSerialImage(images, casTextElements) {
    if (!images || images.length === 0) return null;
    
    // Score all images
    const scored = images.map(imgData => ({
      ...imgData,
      score: scoreImageForSerial(imgData, casTextElements)
    }));
    
    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);
    
    // Log scores for debugging
    console.log("[MT] Image scores:", scored.map(s => ({
      src: s.src.substring(0, 60) + "...",
      score: s.score,
      type: s.type,
      w: s.element?.naturalWidth || s.element?.width,
      h: s.element?.naturalHeight || s.element?.height
    })));
    
    // Return best if it has reasonable score (>30)
    return scored[0].score > 30 ? scored[0] : null;
  }

  // ====================================================================
  // KHALIFA PATTERN RECOGNITION ENGINE
  // ====================================================================

  const KNOWN_REGIONS = [
    "الاسماعيلية", "الاسماعيليه - فايد", "أبو سلطان", "أبو عطوه",
    "الشيخ زايد", "الجرد", "عين غصين", "الضبعية", "نفيشة",
    "فايد - سرابيوم", "فايد - فنارة", "فايد - كسفريت"
  ];

  const KNOWN_PRODUCT_TYPES = [
    "سخانات مياه", "ثلاجات", "تكييف", "بوتجاز", "بوتجاز و مسطح و فرن",
    "غساله", "غساله اطباق", "عدد", "غير محدد"
  ];

  const KNOWN_SERVICE_TYPES = ["صيانة", "تركيب"];
  const KNOWN_HAS_COMPLAINT = ["نعم", "لا"];

  const KNOWN_COMPLAINT_CODES = [
    "AC03 - (التبريد منعدم)", "AC05 - (الجهاز لا يعمل)", "AC15 - (تركيب وتشغيل)",
    "AC18 - (تسريب مياه من الوحدة الداخليه)", "AC27 - (تجهيزات)", "AC39 - (تم الشراء من العربى)",
    "ACE1 - (E1 Care)", "GI00 - (ترصيد بلاغ أرضى) - تكييف",
    "GI00 - (ترصيد بلاغ أرضى) - سخانات مياه", "GI00 - (ترصيد بلاغ أرضى) - غساله",
    "GR01 - (لا تبرد فى الكابينه نهائيا)", "GR02 - (لا تجمد فى الفريزر)",
    "GR06 - (التبريد ضعيف فى الكابينه)", "GS13 - (الشعلات تفصل تلقائيا)",
    "DW12 - (تركيب وتشغيل)"
  ];

  const ADDRESS_KEYWORDS = [
    "منزل", "خاص", "شقه", "شقة", "دور", "بجوار", "شارع", "قرية",
    "عزبه", "عزبة", "بلوك", "قطعه", "قطعة", "مساكن", "حي",
    "التعاون", "الدائري", "العنوان"
  ];

  const CALL_CENTER_KEYWORDS = [
    "العطل متكرر", "الثلاجه بتبوظ", "الغسالة", "الغساله", "الموديل غير معروف",
    "النار بترعش", "الطرد ضعيف", "اللوك لايقفل", "العطل أن برنامج",
    "العطل ان", "بيدي رمز", "المياه لا تتحرك", "الارقام تقلب",
    "التحربر", "تريد استكمال البلاغ"
  ];

  const OFFICE_NOTES_PATTERN = /\d{9,}\s*(بورسعيد|EPOT|E\s*P\s*O\s*T)/i;
  const CAS_PATTERN = /\bCAS\d{14}\b/;
  const AC_PATTERN = /\bAC-[A-Z]{2,4}-[A-Z0-9]{8,}\b/;
  const SAP_PATTERN = /\b\d{9}\b/;
  const DATE_PATTERN = /\b(\d{1,2}\/\d{1,2}\/\d{4})\b/;
  const PHONE_PATTERN = /\b01[0-9]{9}\b/;

  function extractCASNumber(text) { const m = text.match(CAS_PATTERN); return m ? m[0] : undefined; }
  function extractAltRequestNumber(text) { const m = text.match(AC_PATTERN); return m ? m[0] : undefined; }
  function extractSAPNumber(text) { const m = text.match(SAP_PATTERN); return (m && m[0].length === 9) ? m[0] : undefined; }
  function extractDate(text) { const m = text.match(DATE_PATTERN); return m ? m[1] : undefined; }
  function extractPhone(text) { const m = text.match(PHONE_PATTERN); return m ? m[0] : undefined; }

  function extractRegion(text) { for (const r of KNOWN_REGIONS) if (text.includes(r)) return r; return undefined; }
  function extractProductType(text) { for (const p of KNOWN_PRODUCT_TYPES) if (text.includes(p)) return p; return undefined; }
  function extractServiceType(text) { for (const s of KNOWN_SERVICE_TYPES) if (text.includes(s)) return s; return undefined; }
  function extractHasComplaint(text) { for (const v of KNOWN_HAS_COMPLAINT) if (text.includes(v)) return v; return undefined; }
  function extractComplaintCode(text) { for (const c of KNOWN_COMPLAINT_CODES) if (text.includes(c)) return c; const g = text.match(/\b[A-Z]{2}\d{2}\s*-\s*\([^)]+\)/); return g ? g[0] : undefined; }
  function extractAddress(text) { const lines = text.split(/\n|،|,/).map(s => s.trim()).filter(Boolean); for (const line of lines) { const hits = ADDRESS_KEYWORDS.filter(k => line.includes(k)).length; if (hits >= 2 && line.length > 15) return line; } return undefined; }
  function extractClientName(text, casNumber) { if (casNumber) { const idx = text.indexOf(casNumber); if (idx >= 0) { const after = text.slice(idx + casNumber.length).trim(); const m = after.match(/^[\u0600-\u06FF\s]{4,50}/); if (m) { const name = m[0].trim(); const words = name.split(/\s+/).filter(w => w.length > 1); if (words.length >= 2 && words.length <= 4 && !/\d/.test(name)) return name; } } } const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean); for (const line of lines) { const m = line.match(/^([\u0600-\u06FF]{2,}\s+){1,3}[\u0600-\u06FF]{2,}$/); if (m && !line.includes("CAS") && !line.includes("العنوان") && !line.includes("شكوى")) return m[0]; } return undefined; }
  function extractOfficeNotes(text) { const m = text.match(OFFICE_NOTES_PATTERN); return m ? m[0] : undefined; }
  function extractCallCenterNotes(text) { for (const kw of CALL_CENTER_KEYWORDS) { if (text.includes(kw)) { const sentences = text.split(/[.!؟؟]/); for (const s of sentences) if (s.includes(kw)) return s.trim(); } } return undefined; }

  function extractAllFields(text) {
    const casNumber = extractCASNumber(text);
    const altRequestNumber = extractAltRequestNumber(text);
    const sapNumber = extractSAPNumber(text);
    const date = extractDate(text);
    const phone = extractPhone(text);
    const region = extractRegion(text);
    const productType = extractProductType(text);
    const serviceType = extractServiceType(text);
    const hasComplaint = extractHasComplaint(text);
    const complaint = extractComplaintCode(text);
    const address = extractAddress(text);
    const clientName = extractClientName(text, casNumber);
    const officeNotes = extractOfficeNotes(text);
    const callCenterNotes = extractCallCenterNotes(text);

    const fields = [casNumber, altRequestNumber, sapNumber, date, phone, region, productType, serviceType, hasComplaint, complaint, address, clientName, officeNotes, callCenterNotes].filter(Boolean).length;
    const confidence = Math.min(fields / 10, 1);

    return { casNumber, altRequestNumber, clientName, region, address, productType, complaint, bookingDate: date, serviceType, hasComplaint, sapNumber, phone, officeNotes, callCenterNotes, confidence, rawText: text };
  }

  function isValidMaintenanceMessage(text) {
    const fields = extractAllFields(text);
    const hasId = !!fields.casNumber || !!fields.altRequestNumber;
    const fieldCount = [fields.clientName, fields.region, fields.address, fields.productType, fields.complaint, fields.bookingDate, fields.serviceType, fields.sapNumber].filter(Boolean).length;
    return hasId && fieldCount >= 3 && fields.confidence >= 0.3;
  }

  // ====================================================================
  // ENHANCED IMAGE EXTRACTION FOR MESSENGER
  // ====================================================================

  function findMessageImages() {
    const images = [];
    const seenSrcs = new Set();

    // Strategy 1: Direct blob: URLs
    document.querySelectorAll('img[src^="blob:"]').forEach(img => {
      const src = img.src;
      if (!seenSrcs.has(src)) { seenSrcs.add(src); images.push({ element: img, src, type: 'blob' }); }
    });

    // Strategy 2: data: URLs
    document.querySelectorAll('img[src^="data:"]').forEach(img => {
      const src = img.src;
      if (!seenSrcs.has(src)) { seenSrcs.add(src); images.push({ element: img, src, type: 'data' }); }
    });

    // Strategy 3: Images inside message bubble containers
    const messageContainers = document.querySelectorAll('[role="article"], [data-testid="message"], .msg, [class*="message"], [class*="bubble"]');
    messageContainers.forEach(container => {
      container.querySelectorAll('img').forEach(img => {
        const src = img.src;
        if (src && !seenSrcs.has(src)) {
          const width = img.naturalWidth || img.width || 0;
          const height = img.naturalHeight || img.height || 0;
          if (width > 50 && height > 50) { seenSrcs.add(src); images.push({ element: img, src, type: 'message-img' }); }
        }
      });
    });

    // Strategy 4: Media attachment areas
    document.querySelectorAll('[class*="attachment"] img, [class*="media"] img, [class*="photo"] img, [class*="image"] img').forEach(img => {
      const src = img.src;
      if (src && !seenSrcs.has(src)) {
        const width = img.naturalWidth || img.width || 0;
        const height = img.naturalHeight || img.height || 0;
        if (width > 50 && height > 50) { seenSrcs.add(src); images.push({ element: img, src, type: 'media-img' }); }
      }
    });

    // Strategy 5: Data attributes
    document.querySelectorAll('[data-src^="blob:"], [data-src^="data:"], [data-src*="facebook.com"], [data-src*="fbcdn.net"]').forEach(el => {
      const src = el.getAttribute('data-src') || el.src;
      if (src && !seenSrcs.has(src)) { seenSrcs.add(src); images.push({ element: el, src, type: 'data-attr' }); }
    });

    // Strategy 6: Background images
    document.querySelectorAll('[style*="background-image"]').forEach(el => {
      const style = window.getComputedStyle(el);
      const bgImage = style.backgroundImage;
      const match = bgImage.match(/url\(["']?(.*?)["']?\)/);
      if (match) {
        const src = match[1];
        if (src && !seenSrcs.has(src) && (src.startsWith('blob:') || src.startsWith('data:') || src.includes('fbcdn') || src.includes('facebook.com'))) {
          seenSrcs.add(src);
          const tempImg = new Image(); tempImg.src = src;
          images.push({ element: tempImg, src, type: 'bg-image' });
        }
      }
    });

    return images;
  }

  // ====================================================================
  // EXTRACT CONTENT - Enhanced with smart image selection
  // ====================================================================

  async function extractContent(force = false) {
    const data = { text: [], images: [], structured: [], bestSerialImage: null };

    // First pass: collect CAS text elements for proximity scoring
    const casTextElements = [];
    document.querySelectorAll('span[dir="auto"], div[dir="auto"]').forEach((el) => {
      const text = el.textContent.trim();
      if (text && text.includes("CAS") && text.length > 8) {
        if (!force && seenHashes.has(text)) return;
        seenHashes.add(text);
        if (!data.text.includes(text)) {
          data.text.push(text);
          casTextElements.push(el);
          if (isValidMaintenanceMessage(text)) {
            data.structured.push(extractAllFields(text));
          }
        }
      }
    });

    // Find all images
    const messageImages = findMessageImages();
    setProgress(10, `تم العثور على ${messageImages.length} صورة...`);

    // Select best image for serial number
    const bestImage = selectBestSerialImage(messageImages, casTextElements);
    
    if (bestImage) {
      setProgress(30, `جاري تحويل أفضل صورة (درجة: ${bestImage.score})...`);
      let converted = null;

      if (bestImage.type === 'blob') {
        converted = await blobUrlToBase64(bestImage.src);
      } else if (bestImage.type === 'data') {
        converted = dataUrlToBase64(bestImage.src);
      } else {
        converted = await imgElementToBase64(bestImage.element);
      }

      if (converted) {
        data.bestSerialImage = {
          url: bestImage.src,
          dataUrl: `data:${converted.mimeType};base64,${converted.base64}`,
          mime: converted.mimeType,
          name: "serial_candidate.jpg",
          score: bestImage.score
        };
        data.images.push(data.bestSerialImage);
        setProgress(80, "تم تحويل الصورة بنجاح");
      } else {
        setProgress(80, "فشل تحويل الصورة", "err");
      }
    } else {
      setProgress(50, "لم يتم العثور على صورة مناسبة للسيريال");
    }

    // Also process other images (for reference) - but limit to avoid overload
    const otherImages = messageImages.filter(img => img !== bestImage).slice(0, 3);
    for (let i = 0; i < otherImages.length; i++) {
      const imgData = otherImages[i];
      const src = imgData.src;
      if (!force && seenHashes.has(src)) continue;
      seenHashes.add(src);

      setProgress(50 + (i * 10), `جاري معالجة صورة إضافية ${i + 1}/${otherImages.length}...`);
      
      let converted = null;
      if (imgData.type === 'blob') converted = await blobUrlToBase64(src);
      else if (imgData.type === 'data') converted = dataUrlToBase64(src);
      else converted = await imgElementToBase64(imgData.element);

      if (converted) {
        data.images.push({
          url: src,
          dataUrl: `data:${converted.mimeType};base64,${converted.base64}`,
          mime: converted.mimeType,
          name: `capture_${i + 1}.jpg`,
        });
      }
    }

    setProgress(100, "اكتمل الالتقاط");
    return data;
  }

  async function sendToOffice(data) {
    return new Promise((resolve) => {
      // Set a timeout in case the background script doesn't respond
      // Must be longer than FETCH_TIMEOUT_MS (90s) in background.js
      const timeoutId = setTimeout(() => {
        resolve({ ok: false, error: "BACKGROUND_TIMEOUT: Service worker did not respond within 100s" });
      }, 105000);
      
      chrome.runtime.sendMessage(
        {
          action: "MT_CAPTURE_MESSAGES",
          payload: { 
            text: data.text.join("\n"), 
            attachments: data.images,
            structured: data.structured || [],
            bestSerialImage: data.bestSerialImage || null, // Flag the best image for Maintenance Assistant
          },
        },
        (response) => {
          clearTimeout(timeoutId);
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(response ?? { ok: true });
        }
      );
    });
  }

  async function runCapture(force) {
    if (running) return;
    running = true;
    setStatus("جارٍ الالتقاط...");
    setProgress(0, "بدء الالتقاط...");
    try {
      const data = await extractContent(force);
      if (!data.text.length && !data.images.length) {
        setStatus("لا توجد رسائل جديدة", "ok");
        return;
      }
      const result = await sendToOffice(data);
      if (result?.ok) {
        const bestInfo = data.bestSerialImage ? ` | أفضل صورة للسيريال: ${data.bestSerialImage.score}%` : "";
        setStatus(`تم الإرسال ✓ (${data.text.length} نص، ${data.images.length} صورة)${bestInfo}`, "ok");
      } else {
        setStatus(`خطأ: ${result?.error ?? "unknown"}`, "err");
      }
    } catch (error) {
      setStatus(`خطأ: ${error instanceof Error ? error.message : String(error)}`, "err");
    } finally {
      running = false;
      progressContainer.classList.remove("visible");
    }
  }

  // --- Draggable ---
  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;

  headerEl.addEventListener("mousedown", (e) => {
    if (e.target.closest(".mt-capture-btn-close")) return;
    const rect = root.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    isDragging = true;
    root.classList.add("dragging");
    root.style.left = `${rect.left}px`;
    root.style.top = `${rect.top}px`;
    root.style.right = "auto";
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    const maxLeft = Math.max(0, window.innerWidth - root.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - root.offsetHeight);
    const left = Math.min(Math.max(0, e.clientX - offsetX), maxLeft);
    const top = Math.min(Math.max(0, e.clientY - offsetY), maxTop);
    root.style.left = `${left}px`;
    root.style.top = `${top}px`;
  });

  document.addEventListener("mouseup", () => {
    if (!isDragging) return;
    isDragging = false;
    root.classList.remove("dragging");
  });

  headerEl.addEventListener("mousedown", (e) => {
    if (e.target.closest(".mt-capture-btn-close")) return;
    const rect = root.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    isDragging = true;
    root.classList.add("dragging");
    root.style.left = `${rect.left}px`;
    root.style.top = `${rect.top}px`;
    root.style.right = "auto";
    e.preventDefault();
  });

  root.addEventListener("click", (e) => {
    if (root.classList.contains("mt-collapsed") && !isDragging) {
      root.classList.remove("mt-collapsed");
    }
  });

  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    root.classList.toggle("mt-collapsed");
  });

  captureBtn.addEventListener("click", () => runCapture(false));

  autoBtn.addEventListener("click", () => {
    if (autoCaptureInterval) {
      clearInterval(autoCaptureInterval);
      autoCaptureInterval = null;
      autoBtn.classList.remove("active");
      autoBtn.textContent = "⏰ تفعيل التقاط تلقائي";
      setStatus("تم إيقاف الالتقاط التلقائي");
      chrome.storage.local.set({ mtAutoCapture: false });
      return;
    }

    const mins = parseInt(intervalSelect.value, 10) || 30;
    autoCaptureInterval = setInterval(() => runCapture(false), mins * 60 * 1000);
    autoBtn.classList.add("active");
    autoBtn.textContent = `⏹ إيقاف التلقائي (${mins} د)`;
    setStatus(`الالتقاط التلقائي كل ${mins} دقيقة`, "ok");
    chrome.storage.local.set({ mtAutoCapture: true, mtInterval: mins });
    runCapture(false);
  });
})();